use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
#[cfg(windows)]
use tauri::Manager;

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct TranslationPack {
    version: u32,
    language: String,
    entries: BTreeMap<String, Entry>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    source: String,
    text: String,
}

// The locale is used in the filename and as additional DPAPI entropy.
// Accept short ASCII language tags, including scripts, regions and numeric subtags.
fn locale_key(language: &str) -> Result<String, String> {
    let mut parts = language.split('-');
    let primary = parts.next().unwrap_or_default();
    if language.len() > 35
        || !(2..=8).contains(&primary.len())
        || !primary.bytes().all(|c| c.is_ascii_alphabetic())
        || parts
            .any(|s| !(1..=8).contains(&s.len()) || !s.bytes().all(|c| c.is_ascii_alphanumeric()))
    {
        return Err("无效的语言代号".into());
    }
    Ok(language.to_ascii_lowercase())
}

impl TranslationPack {
    fn valid_for(&self, locale: &str) -> bool {
        self.version == 1
            && self.language.eq_ignore_ascii_case(locale)
            && self.entries.len() <= 1024
            && self.entries.iter().all(|(key, entry)| {
                !key.is_empty()
                    && key.len() <= 96
                    && !matches!(key.as_str(), "__proto__" | "prototype" | "constructor")
                    && key
                        .bytes()
                        .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-' | b'.'))
                    && [&entry.source, &entry.text]
                        .into_iter()
                        .all(|s| s.len() <= 8192 && !s.trim().is_empty())
            })
    }
}

#[tauri::command]
pub async fn load_translation_cache(
    app: tauri::AppHandle,
    language: String,
) -> Result<Option<TranslationPack>, String> {
    let locale = locale_key(&language)?;
    #[cfg(windows)]
    {
        let dir = app
            .path()
            .app_local_data_dir()
            .map_err(|e| e.to_string())?
            .join("translations");
        tauri::async_runtime::spawn_blocking(move || windows_cache::read(&dir, &locale))
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = (app, locale);
        Ok(None)
    }
}

#[tauri::command]
pub async fn save_translation_cache(
    app: tauri::AppHandle,
    language: String,
    pack: TranslationPack,
) -> Result<(), String> {
    let locale = locale_key(&language)?;
    if !pack.valid_for(&locale) {
        return Err("无效的语言包".into());
    }
    #[cfg(windows)]
    {
        let dir = app
            .path()
            .app_local_data_dir()
            .map_err(|e| e.to_string())?
            .join("translations");
        tauri::async_runtime::spawn_blocking(move || windows_cache::write(&dir, &locale, &pack))
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Err("此平台没有可用的受保护缓存".into())
    }
}

#[cfg(windows)]
mod windows_cache {
    use super::TranslationPack;
    use sha2::{Digest, Sha256};
    use std::fs::{self, File, OpenOptions};
    use std::io::{self, Read, Write};
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use std::ptr::{null, null_mut};
    use std::sync::atomic::{AtomicU64, Ordering};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };

    const MAX_JSON: usize = 1024 * 1024;
    const MAX_CIPHERTEXT: usize = MAX_JSON + 32 * 1024;
    static TEMP_NUMBER: AtomicU64 = AtomicU64::new(0);

    fn cache_path(dir: &Path, locale: &str) -> PathBuf {
        dir.join(format!("locale-{locale}.dpapi"))
    }

    // No CRYPTPROTECT_LOCAL_MACHINE: decryption requires the user's DPAPI credentials.
    fn crypt(input: &[u8], locale: &str, protect: bool) -> io::Result<Vec<u8>> {
        let entropy = format!("cn.cyrene2008.compass/translations/v1/{locale}");
        let blob = |input: &[u8]| CRYPT_INTEGER_BLOB {
            cbData: input.len() as u32,
            pbData: input.as_ptr().cast_mut(),
        };
        let mut output = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: null_mut(),
        };
        unsafe {
            let ok = if protect {
                CryptProtectData(
                    &blob(input),
                    null(),
                    &blob(entropy.as_bytes()),
                    null(),
                    null(),
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut output,
                )
            } else {
                CryptUnprotectData(
                    &blob(input),
                    null_mut(),
                    &blob(entropy.as_bytes()),
                    null(),
                    null(),
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut output,
                )
            };
            if ok == 0 {
                return Err(io::Error::last_os_error());
            }
            let result = if output.pbData.is_null() || output.cbData as usize > MAX_CIPHERTEXT {
                Err(io::Error::new(
                    io::ErrorKind::InvalidData,
                    "无效的语言缓存长度",
                ))
            } else {
                Ok(std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec())
            };
            LocalFree(output.pbData.cast());
            result
        }
    }

    fn decode(ciphertext: &[u8], locale: &str) -> Option<TranslationPack> {
        let clear = crypt(ciphertext, locale, false).ok()?;
        let (digest, json) = clear.split_at_checked(32)?;
        if json.len() > MAX_JSON || Sha256::digest(json)[..] != *digest {
            return None;
        }
        let pack: TranslationPack = serde_json::from_slice(json).ok()?;
        pack.valid_for(locale).then_some(pack)
    }

    pub(super) fn read(dir: &Path, locale: &str) -> Result<Option<TranslationPack>, String> {
        let file = match File::open(cache_path(dir, locale)) {
            Ok(file) => file,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.to_string()),
        };
        let mut bytes = Vec::new();
        file.take((MAX_CIPHERTEXT + 1) as u64)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        if bytes.is_empty() || bytes.len() > MAX_CIPHERTEXT {
            return Ok(None);
        }
        Ok(decode(&bytes, locale))
    }

    pub(super) fn write(dir: &Path, locale: &str, pack: &TranslationPack) -> Result<(), String> {
        let json = serde_json::to_vec(pack).map_err(|e| e.to_string())?;
        if json.len() > MAX_JSON {
            return Err("语言包过大".into());
        }
        // An inner digest detects malformed decrypted data before parsing, in
        // addition to DPAPI's integrity check and the pack's schema/locale checks.
        let mut clear = Sha256::digest(&json).to_vec();
        clear.extend_from_slice(&json);
        let ciphertext = crypt(&clear, locale, true).map_err(|e| e.to_string())?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let path = cache_path(dir, locale);
        let (temp, mut file) = loop {
            let id = TEMP_NUMBER.fetch_add(1, Ordering::Relaxed);
            let temp = dir.join(format!(".locale-{}-{id}.tmp", std::process::id()));
            match OpenOptions::new().create_new(true).write(true).open(&temp) {
                Ok(file) => break (temp, file),
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(e.to_string()),
            }
        };
        let written = file.write_all(&ciphertext).and_then(|_| file.sync_all());
        drop(file);
        let result = written.and_then(|_| {
            let wide = |p: &Path| {
                p.as_os_str()
                    .encode_wide()
                    .chain(Some(0))
                    .collect::<Vec<_>>()
            };
            if unsafe {
                MoveFileExW(
                    wide(&temp).as_ptr(),
                    wide(&path).as_ptr(),
                    MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
                )
            } == 0
            {
                return Err(io::Error::last_os_error());
            }
            Ok(())
        });
        if result.is_err() {
            let _ = fs::remove_file(temp);
        }
        result.map_err(|e| e.to_string())
    }

    #[cfg(test)]
    mod test {
        use super::*;

        #[test]
        fn protected_files_round_trip_and_reject_tampering_or_relocation() {
            let dir = std::env::temp_dir().join(format!(
                "CyreneCompass-translation-test-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            fs::create_dir(&dir).unwrap();
            let mut pack: TranslationPack = serde_json::from_value(serde_json::json!({
                "version": 1, "language": "ja", "entries": {"settings":{"source":"Settings", "text":"固有のテスト文字列"}}
            })).unwrap();
            assert!(read(&dir, "ja").unwrap().is_none());
            write(&dir, "ja", &pack).unwrap();
            pack.entries.get_mut("settings").unwrap().text.push('！');
            write(&dir, "ja", &pack).unwrap();
            assert_eq!(read(&dir, "ja").unwrap().as_ref(), Some(&pack));
            let ja = cache_path(&dir, "ja");
            let other = cache_path(&dir, "de");
            let mut bytes = fs::read(&ja).unwrap();
            for text in ["Settings", "固有のテスト文字列"] {
                assert!(!bytes.windows(text.len()).any(|w| w == text.as_bytes()));
            }
            fs::write(&other, &bytes).unwrap();
            assert!(crypt(&bytes, "de", false).is_err());
            assert!(read(&dir, "de").unwrap().is_none());
            let middle = bytes.len() / 2;
            bytes[middle] ^= 0x80;
            fs::write(&ja, &bytes).unwrap();
            assert!(read(&dir, "ja").unwrap().is_none());
            fs::write(&ja, b"broken").unwrap();
            assert!(read(&dir, "ja").unwrap().is_none());
            fs::remove_file(other).unwrap();
            fs::remove_file(ja).unwrap();
            fs::remove_dir(dir).unwrap();
        }
    }
}

#[cfg(test)]
mod test {
    use super::*;

    #[test]
    fn locale_and_schema_are_validated() {
        assert_eq!(locale_key("zh-Hant").unwrap(), "zh-hant");
        assert_eq!(locale_key("es-419").unwrap(), "es-419");
        for bad in ["", "../en", "en/US", "en--US", "en.", "中文"] {
            assert!(locale_key(bad).is_err());
        }
        let mut pack = TranslationPack {
            version: 1,
            language: "zh-Hant".into(),
            entries: BTreeMap::new(),
        };
        assert!(pack.valid_for("zh-hant"));
        assert!(!pack.valid_for("zh"));
        pack.entries.insert(
            "settings".into(),
            Entry {
                source: "Settings".into(),
                text: "".into(),
            },
        );
        assert!(!pack.valid_for("zh-hant"));
        pack.entries.get_mut("settings").unwrap().text = "a".repeat(8193);
        assert!(!pack.valid_for("zh-hant"));
    }
}
