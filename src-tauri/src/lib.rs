mod commands;
use commands::default::{read, write};
use commands::video::{check_ffmpeg, merge_loops};

#[allow(clippy::missing_panics_doc)]
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Debug)
                        .target(tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout))
                        .build(),
                )?;
            }
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![read, write, merge_loops, check_ffmpeg])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
