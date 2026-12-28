//! 登入分析網站並上傳紀錄。憑證只能上傳，存在 %APPDATA%\SpGachaExport\token.txt。

use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

const SITE: &str = "https://sp-gacha.aixlnyt.workers.dev";

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn random() -> Result<String, String> {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).map_err(|e| e.to_string())?;
    Ok(hex(&b))
}

fn token_path() -> Result<PathBuf, String> {
    let dir = PathBuf::from(std::env::var_os("APPDATA").ok_or("APPDATA")?).join("SpGachaExport");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("token.txt"))
}

fn agent() -> Result<ureq::Agent, String> {
    let tls = native_tls::TlsConnector::new().map_err(|e| e.to_string())?;
    Ok(ureq::AgentBuilder::new().tls_connector(Arc::new(tls)).timeout(Duration::from_secs(30)).build())
}

fn open(url: &str) -> Result<(), String> {
    std::process::Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn()
        .map(drop)
        .map_err(|e| e.to_string())
}

fn login() -> Result<String, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let (state, verifier) = (random()?, random()? + &random()?);
    let challenge = hex(&Sha256::digest(verifier.as_bytes()));
    open(&format!("{SITE}/api/tool/authorize?port={port}&state={state}&challenge={challenge}"))?;

    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(180) {
        let Ok((mut stream, _)) = listener.accept() else {
            std::thread::sleep(Duration::from_millis(100));
            continue;
        };
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
        let mut buf = [0u8; 2048];
        let n = stream.read(&mut buf).unwrap_or(0);
        let request = String::from_utf8_lossy(&buf[..n]);
        let path = request.split_whitespace().nth(1).unwrap_or("");
        let Ok(url) = url::Url::parse(&format!("http://127.0.0.1{path}")) else { continue };
        let get = |k: &str| url.query_pairs().find(|p| p.0 == k).map(|p| p.1.into_owned());
        // state 不符的連線直接忽略
        let (Some(code), true) = (get("code"), get("state").as_deref() == Some(state.as_str())) else { continue };
        let page = concat!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\n\r\n",
            "<!doctype html><meta charset=\"utf-8\"><title>登入完成</title>",
            "<body style=\"margin:0;height:100vh;display:grid;place-items:center;background:#1a1a2e;color:#fff;font-family:sans-serif;text-align:center\">",
            "<div><h1 style=\"color:#ff9f55\">登入完成 · Signed in</h1><p>可以關閉此分頁，回到匯出工具。<br>You can close this tab.</p></div>"
        );
        let _ = stream.write_all(page.as_bytes());
        let body = serde_json::json!({ "code": code, "verifier": verifier }).to_string();
        let text = agent()?
            .post(&format!("{SITE}/api/tool/token"))
            .set("Content-Type", "application/json")
            .send_string(&body)
            .map_err(|e| e.to_string())?
            .into_string()
            .map_err(|e| e.to_string())?;
        let value: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let token = value["token"].as_str().ok_or("no token")?.to_string();
        std::fs::write(token_path()?, &token).map_err(|e| e.to_string())?;
        return Ok(token);
    }
    Err("login timeout".into())
}

/// 回傳新增筆數，成功後開啟分析網站。
pub fn upload(json: &str) -> Result<u64, String> {
    let saved = std::fs::read_to_string(token_path()?).ok();
    let mut fresh = saved.is_none();
    let mut token = match saved {
        Some(t) => t,
        None => login()?,
    };
    loop {
        let sent = agent()?
            .post(&format!("{SITE}/api/tool/import"))
            .set("Authorization", &format!("Bearer {}", token.trim()))
            .send_string(json);
        match sent {
            Ok(res) => {
                let text = res.into_string().map_err(|e| e.to_string())?;
                let value: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
                open(SITE)?;
                return Ok(value["added"].as_u64().unwrap_or(0));
            }
            // 憑證被撤銷時重新登入一次
            Err(ureq::Error::Status(401, _)) if !fresh => {
                fresh = true;
                token = login()?;
            }
            Err(e) => return Err(e.to_string()),
        }
    }
}
