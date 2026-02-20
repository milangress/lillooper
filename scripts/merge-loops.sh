#!/bin/bash
#
# Merge all composed loop videos into one continuous video
# Usage: ./merge-loops.sh <session_directory> [output_file]
#
# Example:
#   ./merge-loops.sh ~/Movies/lillooper/lillooper_2025-12-04T17-51-38
#   ./merge-loops.sh ~/Movies/lillooper/lillooper_2025-12-04T17-51-38 my_performance.mp4
#

set -e

# Check for ffmpeg
if ! command -v ffmpeg &> /dev/null; then
    echo "❌ Error: ffmpeg is not installed"
    echo "Install it with: brew install ffmpeg"
    exit 1
fi

# Check arguments
if [ -z "$1" ]; then
    echo "Usage: $0 <session_directory> [output_file]"
    echo ""
    echo "Example:"
    echo "  $0 ~/Movies/lillooper/lillooper_2025-12-04T17-51-38"
    exit 1
fi

SESSION_DIR="$1"
OUTPUT_FILE="${2:-merged_composed.mp4}"

# Expand ~ if present
SESSION_DIR="${SESSION_DIR/#\~/$HOME}"

# Check if directory exists
if [ ! -d "$SESSION_DIR" ]; then
    echo "❌ Error: Directory not found: $SESSION_DIR"
    exit 1
fi

cd "$SESSION_DIR"

# Find composed files and determine extension
FIRST_FILE=$(ls loop_*_composed.* 2>/dev/null | head -1)
if [ -z "$FIRST_FILE" ]; then
    echo "❌ Error: No composed loop files found in $SESSION_DIR"
    exit 1
fi

EXTENSION="${FIRST_FILE##*.}"
echo "📁 Found files with extension: .$EXTENSION"

# Count files
FILE_COUNT=$(ls loop_*_composed.$EXTENSION 2>/dev/null | wc -l | tr -d ' ')
echo "🎬 Found $FILE_COUNT composed loop(s)"

# Create concat list file
CONCAT_LIST=$(mktemp)
trap 'rm -f "$CONCAT_LIST"' EXIT

# Use globbing directly to safely handle spaces in filenames
for f in loop_*_composed."$EXTENSION"; do
    if [[ -e "$f" ]]; then
        echo "file '$PWD/$f'" >> "$CONCAT_LIST"
        echo "  ✓ $f"
    fi
done

# Ensure output has correct extension
if [[ "$OUTPUT_FILE" != *".$EXTENSION" ]]; then
    OUTPUT_FILE="${OUTPUT_FILE%.*}.$EXTENSION"
fi

# Full output path
if [[ "$OUTPUT_FILE" != /* ]]; then
    OUTPUT_PATH="$SESSION_DIR/$OUTPUT_FILE"
else
    OUTPUT_PATH="$OUTPUT_FILE"
fi

echo ""
echo "🔄 Merging videos..."

# Run ffmpeg concatenation (copy codec for speed, no re-encoding)
ffmpeg -f concat -safe 0 -i "$CONCAT_LIST" -c copy "$OUTPUT_PATH" -y -loglevel warning

echo ""
echo "✅ Done! Merged video saved to:"
echo "   $OUTPUT_PATH"

# Get file size
SIZE=$(ls -lh "$OUTPUT_PATH" | awk '{print $5}')
echo "   Size: $SIZE"

