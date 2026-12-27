use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();

    if target_os == "windows" && target_env == "gnu" {
        let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
        let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
        let dll_path = manifest_dir.join("vendor").join("WebView2Loader.dll");
        let shim_c = manifest_dir.join("vendor").join("webview2_loader_shim.c");

        println!("cargo:rerun-if-changed={}", dll_path.display());
        println!("cargo:rerun-if-changed={}", shim_c.display());

        let dll_len = fs::metadata(&dll_path)
            .expect("missing src-tauri/vendor/WebView2Loader.dll")
            .len();

        let dll_path_escaped = dll_path.to_string_lossy().replace('\\', "/");
        let asm_path = out_dir.join("webview2_dll_bytes.S");
        let asm = format!(
            ".section .rdata,\"dr\"\n\
             .globl DISASTERPR_WEBVIEW2_LOADER_DLL\n\
             DISASTERPR_WEBVIEW2_LOADER_DLL:\n\
             .incbin \"{dll_path_escaped}\"\n\
             .globl DISASTERPR_WEBVIEW2_LOADER_DLL_LEN\n\
             .balign 8\n\
             DISASTERPR_WEBVIEW2_LOADER_DLL_LEN:\n\
             .quad {dll_len}\n"
        );
        fs::write(&asm_path, asm).expect("failed to write webview2_dll_bytes.S");

        let cc = env::var("CC_x86_64_pc_windows_gnu")
            .unwrap_or_else(|_| "x86_64-w64-mingw32-gcc".to_string());

        let shim_obj = out_dir.join("webview2_loader_shim.o");
        let bytes_obj = out_dir.join("webview2_dll_bytes.o");

        let st1 = Command::new(&cc)
            .args(["-O2", "-c"])
            .arg(&shim_c)
            .arg("-o")
            .arg(&shim_obj)
            .status()
            .expect("failed to invoke mingw gcc for webview2_loader_shim.c");
        assert!(st1.success(), "compiling webview2_loader_shim.c failed");

        let st2 = Command::new(&cc)
            .args(["-c"])
            .arg(&asm_path)
            .arg("-o")
            .arg(&bytes_obj)
            .status()
            .expect("failed to invoke mingw gcc for webview2_dll_bytes.S");
        assert!(st2.success(), "assembling webview2_dll_bytes.S failed");

        let ar = env::var("AR_x86_64_pc_windows_gnu")
            .unwrap_or_else(|_| "x86_64-w64-mingw32-ar".to_string());
        let lib_path = out_dir.join("libwebview2_loader_shim.a");
        let st3 = Command::new(&ar)
            .args(["rcs"])
            .arg(&lib_path)
            .arg(&shim_obj)
            .arg(&bytes_obj)
            .status()
            .expect("failed to invoke mingw ar");
        assert!(st3.success(), "archiving libwebview2_loader_shim.a failed");

        println!("cargo:rustc-link-search=native={}", out_dir.display());
        println!("cargo:rustc-link-lib=static=webview2_loader_shim");
        println!("cargo:rustc-link-lib=kernel32");
    }

    tauri_build::build()
}
