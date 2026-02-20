use super::errors::Error;
use std::fs;
use std::io::Write;
use std::path::Path;
use std::process::Command;

/// Merge all composed loop videos in a session directory into one video
#[tauri::command]
pub async fn merge_loops(session_dir: String, output_path: String) -> Result<String, Error> {
    let session_path = Path::new(&session_dir);

    if !session_path.exists() {
        return Err(Error::Generic(format!(
            "Session directory not found: {}",
            session_dir
        )));
    }

    // Find all composed files
    let mut composed_files: Vec<_> = fs::read_dir(session_path)?
        .filter_map(|entry| entry.ok())
        .filter(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            name.starts_with("loop_") && name.contains("_composed.")
        })
        .collect();

    if composed_files.is_empty() {
        return Err(Error::Generic(
            "No composed loop files found in session directory".to_string(),
        ));
    }

    // Sort by numerical index to ensure correct natural order
    composed_files.sort_by(|a, b| {
        let a_idx = a
            .file_name()
            .to_string_lossy()
            .strip_prefix("loop_")
            .and_then(|s| s.split('_').next())
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0);
        let b_idx = b
            .file_name()
            .to_string_lossy()
            .strip_prefix("loop_")
            .and_then(|s| s.split('_').next())
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0);
        if a_idx == b_idx {
            a.file_name().cmp(&b.file_name())
        } else {
            a_idx.cmp(&b_idx)
        }
    });

    // Create a temporary concat file for ffmpeg
    let concat_file_path = session_path.join(".concat_list.txt");
    let mut concat_file = fs::File::create(&concat_file_path)?;

    for entry in &composed_files {
        let path = entry.path();
        let path_str = path.display().to_string().replace('\'', "'\\''");
        writeln!(concat_file, "file '{}'", path_str)?;
    }
    concat_file.flush()?;

    let concat_file_str = concat_file_path.to_string_lossy().into_owned();

    // Run ffmpeg
    let output = tokio::process::Command::new("ffmpeg")
        .args([
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            &concat_file_str,
            "-c",
            "copy",
            "-y", // Overwrite output
            &output_path,
        ])
        .output()
        .await;

    // Cleanup concat file
    let _ = fs::remove_file(&concat_file_path);

    match output {
        Ok(result) => {
            if result.status.success() {
                Ok(format!(
                    "Successfully merged {} loops into {}",
                    composed_files.len(),
                    output_path
                ))
            } else {
                let stderr = String::from_utf8_lossy(&result.stderr);
                Err(Error::Generic(format!("ffmpeg failed: {}", stderr)))
            }
        }
        Err(e) => {
            if e.kind() == std::io::ErrorKind::NotFound {
                Err(Error::Generic(
                    "ffmpeg not found. Please install ffmpeg: brew install ffmpeg".to_string(),
                ))
            } else {
                Err(Error::Generic(format!("Failed to run ffmpeg: {}", e)))
            }
        }
    }
}

/// Check if ffmpeg is installed
#[tauri::command]
pub fn check_ffmpeg() -> bool {
    Command::new("ffmpeg")
        .arg("-version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

