use std::io::Cursor;

use png::{BitDepth, ColorType, Decoder, Encoder};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::platform::windows::clipboard::types::RawClipboardImage;

pub const CF_UNICODETEXT_ID: u32 = 13;
pub const CF_DIB_ID: u32 = 8;
pub const CF_DIBV5_ID: u32 = 17;
pub const CF_HDROP_ID: u32 = 15;
pub const CF_BITMAP_ID: u32 = 2;

pub const INTERNAL_MARKER_FORMAT: &str = "DesktopTools.InternalClipboardOp";
pub const HTML_CLIPBOARD_FORMAT: &str = "HTML Format";
pub const RTF_CLIPBOARD_FORMAT: &str = "Rich Text Format";
pub const PNG_CLIPBOARD_FORMAT: &str = "PNG";
pub const WIN_EXCLUDE_MONITOR_FORMAT: &str = "ExcludeClipboardContentFromMonitorProcessing";
pub const WIN_CAN_INCLUDE_HISTORY_FORMAT: &str = "CanIncludeInClipboardHistory";
pub const WIN_CAN_UPLOAD_CLOUD_FORMAT: &str = "CanUploadToCloudClipboard";

#[derive(Debug, Clone, Default)]
pub struct ParsedCfHtml {
    pub raw_cf_html: String,
    pub fragment_html: String,
    pub full_html: String,
    pub source_url: Option<String>,
}

/// Parses Windows `CF_HTML` ("HTML Format") UTF-8 header + byte offsets into HTML fragment & full HTML.
pub fn parse_cf_html(bytes: &[u8]) -> Option<ParsedCfHtml> {
    let raw = String::from_utf8_lossy(bytes)
        .trim_end_matches('\0')
        .to_string();
    if raw.is_empty() {
        return None;
    }

    let mut start_html: Option<usize> = None;
    let mut end_html: Option<usize> = None;
    let mut start_frag: Option<usize> = None;
    let mut end_frag: Option<usize> = None;
    let mut source_url: Option<String> = None;

    for line in raw.lines().take(16) {
        let trimmed = line.trim();
        if trimmed.starts_with('<') {
            break;
        }
        if let Some((key, val)) = trimmed.split_once(':') {
            let key_lower = key.trim().to_ascii_lowercase();
            let val_trimmed = val.trim();
            match key_lower.as_str() {
                "starthtml" => start_html = val_trimmed.parse::<usize>().ok(),
                "endhtml" => end_html = val_trimmed.parse::<usize>().ok(),
                "startfragment" => start_frag = val_trimmed.parse::<usize>().ok(),
                "endfragment" => end_frag = val_trimmed.parse::<usize>().ok(),
                "sourceurl" if !val_trimmed.is_empty() => {
                    source_url = Some(val_trimmed.to_string());
                }
                _ => {}
            }
        }
    }

    let raw_bytes = raw.as_bytes();
    let slice_utf8 = |start: Option<usize>, end: Option<usize>| -> Option<String> {
        let s = start?;
        let e = end?;
        if s <= e && e <= raw_bytes.len() {
            Some(String::from_utf8_lossy(&raw_bytes[s..e]).to_string())
        } else {
            None
        }
    };

    let fragment_html = slice_utf8(start_frag, end_frag)
        .or_else(|| {
            let start_marker = "<!--StartFragment-->";
            let end_marker = "<!--EndFragment-->";
            let s = raw.find(start_marker)? + start_marker.len();
            let e = raw[s..].find(end_marker)? + s;
            Some(raw[s..e].to_string())
        })
        .unwrap_or_else(|| raw.clone());

    let full_html = slice_utf8(start_html, end_html).unwrap_or_else(|| fragment_html.clone());

    Some(ParsedCfHtml {
        raw_cf_html: raw,
        fragment_html,
        full_html,
        source_url,
    })
}

/// Builds a valid Windows `CF_HTML` UTF-8 byte buffer with zero-padded 10-digit byte offsets.
pub fn build_cf_html(fragment: &str) -> Vec<u8> {
    if fragment.contains("StartHTML:") && fragment.contains("StartFragment:") {
        let mut out = fragment.as_bytes().to_vec();
        if !out.ends_with(&[0]) {
            out.push(0);
        }
        return out;
    }

    let header_template = concat!(
        "Version:0.9\r\n",
        "StartHTML:0000000000\r\n",
        "EndHTML:0000000000\r\n",
        "StartFragment:0000000000\r\n",
        "EndFragment:0000000000\r\n",
    );
    let prefix = "<html>\r\n<body>\r\n<!--StartFragment-->";
    let suffix = "<!--EndFragment-->\r\n</body>\r\n</html>";

    let start_html = header_template.len();
    let start_fragment = start_html + prefix.len();
    let end_fragment = start_fragment + fragment.len();
    let end_html = end_fragment + suffix.len();

    let header = format!(
        "Version:0.9\r\nStartHTML:{start_html:010}\r\nEndHTML:{end_html:010}\r\nStartFragment:{start_fragment:010}\r\nEndFragment:{end_fragment:010}\r\n"
    );

    let mut out = Vec::with_capacity(end_html + 1);
    out.extend_from_slice(header.as_bytes());
    out.extend_from_slice(prefix.as_bytes());
    out.extend_from_slice(fragment.as_bytes());
    out.extend_from_slice(suffix.as_bytes());
    out.push(0);
    out
}

/// Lightweight safe RTF to plain-text extractor for preview/indexing without executing control words.
pub fn extract_plain_text_from_rtf(rtf: &str) -> String {
    let mut out = String::new();
    let chars: Vec<char> = rtf.chars().collect();
    let mut i = 0usize;
    let mut depth = 0i32;
    let mut skip_depth: Option<i32> = None;

    while i < chars.len() {
        let ch = chars[i];
        match ch {
            '{' => {
                depth += 1;
                let rest: String = chars[i + 1..chars.len().min(i + 24)].iter().collect();
                if skip_depth.is_none()
                    && (rest.starts_with("\\fonttbl")
                        || rest.starts_with("\\colortbl")
                        || rest.starts_with("\\stylesheet")
                        || rest.starts_with("\\info")
                        || rest.starts_with("\\pict")
                        || rest.starts_with("\\object")
                        || rest.starts_with("\\*\\"))
                {
                    skip_depth = Some(depth);
                }
                i += 1;
            }
            '}' => {
                if skip_depth == Some(depth) {
                    skip_depth = None;
                }
                depth = (depth - 1).max(0);
                i += 1;
            }
            '\\' => {
                i += 1;
                if i >= chars.len() {
                    break;
                }
                let next = chars[i];
                if matches!(next, '\\' | '{' | '}') {
                    if skip_depth.is_none() {
                        out.push(next);
                    }
                    i += 1;
                } else if next == '\'' && i + 2 < chars.len() {
                    let hex: String = chars[i + 1..i + 3].iter().collect();
                    if skip_depth.is_none() {
                        if let Ok(byte) = u8::from_str_radix(&hex, 16) {
                            if (0x20..=0x7e).contains(&byte) {
                                out.push(byte as char);
                            }
                        }
                    }
                    i += 3;
                } else if next == '~' {
                    if skip_depth.is_none() {
                        out.push(' ');
                    }
                    i += 1;
                } else {
                    let word_start = i;
                    while i < chars.len() && chars[i].is_ascii_alphabetic() {
                        i += 1;
                    }
                    let word: String = chars[word_start..i].iter().collect();
                    let mut param_val: Option<i64> = None;
                    if i < chars.len() && (chars[i] == '-' || chars[i].is_ascii_digit()) {
                        let p_start = i;
                        if chars[i] == '-' {
                            i += 1;
                        }
                        while i < chars.len() && chars[i].is_ascii_digit() {
                            i += 1;
                        }
                        let num_str: String = chars[p_start..i].iter().collect();
                        param_val = num_str.parse::<i64>().ok();
                    }
                    if i < chars.len() && chars[i] == ' ' {
                        i += 1;
                    }
                    if skip_depth.is_none() {
                        match word.as_str() {
                            "par" | "line" => out.push('\n'),
                            "tab" => out.push('\t'),
                            "u" => {
                                if let Some(code) = param_val {
                                    let code_u32 = if code < 0 {
                                        (code + 65536) as u32
                                    } else {
                                        code as u32
                                    };
                                    if let Some(c) = char::from_u32(code_u32) {
                                        out.push(c);
                                    }
                                    if i < chars.len() && chars[i] == '?' {
                                        i += 1;
                                    }
                                }
                            }
                            _ => {}
                        }
                    }
                }
            }
            '\r' | '\n' => {
                i += 1;
            }
            _ => {
                if skip_depth.is_none() {
                    out.push(ch);
                }
                i += 1;
            }
        }
    }

    out.trim().to_string()
}

fn read_u16_le(bytes: &[u8], offset: usize) -> Option<u16> {
    let slice = bytes.get(offset..offset + 2)?;
    Some(u16::from_le_bytes([slice[0], slice[1]]))
}

fn read_u32_le(bytes: &[u8], offset: usize) -> Option<u32> {
    let slice = bytes.get(offset..offset + 4)?;
    Some(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_i32_le(bytes: &[u8], offset: usize) -> Option<i32> {
    let slice = bytes.get(offset..offset + 4)?;
    Some(i32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

/// Decodes a PNG clipboard payload into normalized `RawClipboardImage`.
pub fn normalize_png_clipboard_bytes(png_bytes: &[u8]) -> AppResult<RawClipboardImage> {
    let decoder = Decoder::new(Cursor::new(png_bytes));
    let reader = decoder
        .read_info()
        .map_err(|e| AppError::new(ErrorCode::InvalidArgument).with_source(e))?;
    let info = reader.info();
    let has_alpha = matches!(info.color_type, ColorType::Rgba | ColorType::GrayscaleAlpha);
    Ok(RawClipboardImage {
        png_bytes: png_bytes.to_vec(),
        width: info.width,
        height: info.height,
        source_format: PNG_CLIPBOARD_FORMAT.to_string(),
        has_alpha,
    })
}

/// Converts Windows `CF_DIB` or `CF_DIBV5` bytes (24bpp/32bpp BI_RGB/BI_BITFIELDS/1bpp/4bpp/8bpp) into RGBA PNG.
pub fn dib_to_png(dib: &[u8], format_label: &str) -> AppResult<RawClipboardImage> {
    let header_size =
        read_u32_le(dib, 0).ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))? as usize;
    if header_size < 40 || header_size > dib.len() {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }

    let raw_w = read_i32_le(dib, 4).ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
    let raw_h = read_i32_le(dib, 8).ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
    let planes = read_u16_le(dib, 12).ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
    let bpp = read_u16_le(dib, 14).ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
    let compression =
        read_u32_le(dib, 16).ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
    let clr_used = read_u32_le(dib, 32).ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;

    if raw_w <= 0 || raw_h == 0 || planes != 1 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let width = raw_w as u32;
    let top_down = raw_h < 0;
    let height = raw_h.unsigned_abs();

    // Guard against corrupted giant images (> 80 MP)
    if u64::from(width) * u64::from(height) > 80_000_000 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }

    // BI_RGB = 0, BI_BITFIELDS = 3
    if compression != 0 && compression != 3 {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }

    let mut mask_r = 0x00ff_0000u32;
    let mut mask_g = 0x0000_ff00u32;
    let mut mask_b = 0x0000_00ffu32;
    let mut mask_a = 0xff00_0000u32;
    let mut extra_masks = 0usize;

    if compression == 3 {
        if header_size == 40 {
            if let (Some(mr), Some(mg), Some(mb)) = (
                read_u32_le(dib, 40),
                read_u32_le(dib, 44),
                read_u32_le(dib, 48),
            ) {
                mask_r = mr;
                mask_g = mg;
                mask_b = mb;
                extra_masks = 12;
            }
        } else if header_size >= 56 {
            mask_r = read_u32_le(dib, 40).unwrap_or(mask_r);
            mask_g = read_u32_le(dib, 44).unwrap_or(mask_g);
            mask_b = read_u32_le(dib, 48).unwrap_or(mask_b);
            mask_a = read_u32_le(dib, 52).unwrap_or(mask_a);
        }
    }

    let palette_entries = if bpp <= 8 {
        if clr_used > 0 {
            clr_used as usize
        } else {
            1usize << bpp
        }
    } else {
        0
    };
    let palette_offset = header_size + extra_masks;
    let pixel_offset = palette_offset + palette_entries * 4;
    if pixel_offset > dib.len() {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }

    let row_stride = (usize::from(bpp) * width as usize).div_ceil(32) * 4;
    let needed_bytes = row_stride
        .checked_mul(height as usize)
        .ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
    if pixel_offset + needed_bytes > dib.len() {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }

    let pixels = &dib[pixel_offset..];
    let mut rgba = vec![0u8; (width as usize) * (height as usize) * 4];
    let mut any_non_zero_alpha = false;

    for y in 0..height as usize {
        let src_y = if top_down {
            y
        } else {
            (height as usize) - 1 - y
        };
        let row = &pixels[src_y * row_stride..(src_y + 1) * row_stride];
        for x in 0..width as usize {
            let dst = (y * width as usize + x) * 4;
            match bpp {
                32 => {
                    let px = read_u32_le(row, x * 4).unwrap_or(0);
                    if compression == 3 {
                        rgba[dst] = extract_masked_channel(px, mask_r);
                        rgba[dst + 1] = extract_masked_channel(px, mask_g);
                        rgba[dst + 2] = extract_masked_channel(px, mask_b);
                        let a = if mask_a != 0 {
                            extract_masked_channel(px, mask_a)
                        } else {
                            255
                        };
                        if a != 0 {
                            any_non_zero_alpha = true;
                        }
                        rgba[dst + 3] = a;
                    } else {
                        rgba[dst] = row[x * 4 + 2];
                        rgba[dst + 1] = row[x * 4 + 1];
                        rgba[dst + 2] = row[x * 4];
                        let a = row[x * 4 + 3];
                        if a != 0 {
                            any_non_zero_alpha = true;
                        }
                        rgba[dst + 3] = a;
                    }
                }
                24 => {
                    rgba[dst] = row[x * 3 + 2];
                    rgba[dst + 1] = row[x * 3 + 1];
                    rgba[dst + 2] = row[x * 3];
                    rgba[dst + 3] = 255;
                }
                16 => {
                    let val = u32::from(read_u16_le(row, x * 2).unwrap_or(0));
                    if compression == 3 {
                        rgba[dst] = extract_masked_channel(val, mask_r);
                        rgba[dst + 1] = extract_masked_channel(val, mask_g);
                        rgba[dst + 2] = extract_masked_channel(val, mask_b);
                    } else {
                        rgba[dst] = (((val >> 10) & 0x1f) * 255 / 31) as u8;
                        rgba[dst + 1] = (((val >> 5) & 0x1f) * 255 / 31) as u8;
                        rgba[dst + 2] = ((val & 0x1f) * 255 / 31) as u8;
                    }
                    rgba[dst + 3] = 255;
                }
                8 | 4 | 1 => {
                    let idx = match bpp {
                        8 => usize::from(row[x]),
                        4 => {
                            let byte = row[x / 2];
                            usize::from(if x % 2 == 0 { byte >> 4 } else { byte & 0x0f })
                        }
                        _ => {
                            let byte = row[x / 8];
                            usize::from((byte >> (7 - (x % 8))) & 1)
                        }
                    };
                    if idx < palette_entries {
                        let p = palette_offset + idx * 4;
                        rgba[dst] = dib[p + 2];
                        rgba[dst + 1] = dib[p + 1];
                        rgba[dst + 2] = dib[p];
                        rgba[dst + 3] = 255;
                    } else {
                        rgba[dst + 3] = 255;
                    }
                }
                _ => return Err(AppError::new(ErrorCode::InvalidArgument)),
            }
        }
    }

    // Many Windows screenshots write 32bpp BI_RGB with alpha = 0 across every pixel.
    if bpp == 32 && !any_non_zero_alpha {
        for chunk in rgba.chunks_exact_mut(4) {
            chunk[3] = 255;
        }
    }

    let mut png_bytes = Vec::new();
    {
        let mut encoder = Encoder::new(&mut png_bytes, width, height);
        encoder.set_color(ColorType::Rgba);
        encoder.set_depth(BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| AppError::internal().with_source(e))?;
        writer
            .write_image_data(&rgba)
            .map_err(|e| AppError::internal().with_source(e))?;
    }

    Ok(RawClipboardImage {
        png_bytes,
        width,
        height,
        source_format: format_label.to_string(),
        has_alpha: any_non_zero_alpha,
    })
}

fn extract_masked_channel(value: u32, mask: u32) -> u8 {
    if mask == 0 {
        return 0;
    }
    let shift = mask.trailing_zeros();
    let shifted_mask = mask >> shift;
    let raw = (value & mask) >> shift;
    if shifted_mask == 0 {
        0
    } else {
        ((u64::from(raw) * 255) / u64::from(shifted_mask)) as u8
    }
}

/// Converts PNG bytes into a bottom-up 32bpp `CF_DIB` buffer so native Windows apps can paste images directly.
pub fn png_to_dib(png_bytes: &[u8]) -> AppResult<Vec<u8>> {
    let decoder = Decoder::new(Cursor::new(png_bytes));
    let mut reader = decoder
        .read_info()
        .map_err(|e| AppError::new(ErrorCode::InvalidArgument).with_source(e))?;
    let buf_size = reader
        .output_buffer_size()
        .ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
    let mut raw = vec![0u8; buf_size];
    let info = reader
        .next_frame(&mut raw)
        .map_err(|e| AppError::new(ErrorCode::InvalidArgument).with_source(e))?;

    let w = info.width;
    let h = info.height;
    let pixel_count = (w as usize) * (h as usize);
    let mut bgra_rows = vec![0u8; pixel_count * 4];

    for y in 0..h as usize {
        let dst_y = (h as usize) - 1 - y;
        for x in 0..w as usize {
            let src_idx = y * (w as usize) + x;
            let dst_idx = (dst_y * (w as usize) + x) * 4;
            let (r, g, b, a) = match info.color_type {
                ColorType::Rgba => {
                    let s = src_idx * 4;
                    (raw[s], raw[s + 1], raw[s + 2], raw[s + 3])
                }
                ColorType::Rgb => {
                    let s = src_idx * 3;
                    (raw[s], raw[s + 1], raw[s + 2], 255)
                }
                ColorType::GrayscaleAlpha => {
                    let s = src_idx * 2;
                    (raw[s], raw[s], raw[s], raw[s + 1])
                }
                ColorType::Grayscale => (raw[src_idx], raw[src_idx], raw[src_idx], 255),
                ColorType::Indexed => return Err(AppError::new(ErrorCode::InvalidArgument)),
            };
            bgra_rows[dst_idx] = b;
            bgra_rows[dst_idx + 1] = g;
            bgra_rows[dst_idx + 2] = r;
            bgra_rows[dst_idx + 3] = a;
        }
    }

    let image_size = bgra_rows.len() as u32;
    let mut dib = Vec::with_capacity(40 + bgra_rows.len());
    dib.extend_from_slice(&40u32.to_le_bytes()); // biSize
    dib.extend_from_slice(&(w as i32).to_le_bytes()); // biWidth
    dib.extend_from_slice(&(h as i32).to_le_bytes()); // biHeight (positive = bottom-up)
    dib.extend_from_slice(&1u16.to_le_bytes()); // biPlanes
    dib.extend_from_slice(&32u16.to_le_bytes()); // biBitCount
    dib.extend_from_slice(&0u32.to_le_bytes()); // biCompression = BI_RGB
    dib.extend_from_slice(&image_size.to_le_bytes());
    dib.extend_from_slice(&0i32.to_le_bytes());
    dib.extend_from_slice(&0i32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());
    dib.extend_from_slice(&bgra_rows);
    Ok(dib)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrips_cf_html_offsets() {
        let cf = build_cf_html("<p>Hello <strong>World</strong></p>");
        let parsed = parse_cf_html(&cf);
        assert!(parsed.is_some());
        if let Some(html) = parsed {
            assert_eq!(html.fragment_html, "<p>Hello <strong>World</strong></p>");
            assert!(html.full_html.contains("<html>"));
        }
    }

    #[test]
    fn extracts_plain_text_from_rtf() {
        let rtf = r#"{\rtf1\ansi{\fonttbl{\f0 Consolas;}}\par Hello \b World\b0\tab 123\par}"#;
        let text = extract_plain_text_from_rtf(rtf);
        assert_eq!(text, "Hello World\t123");
    }

    #[test]
    fn converts_32bpp_dib_to_png_and_back() {
        let mut dib = Vec::new();
        dib.extend_from_slice(&40u32.to_le_bytes());
        dib.extend_from_slice(&2i32.to_le_bytes());
        dib.extend_from_slice(&2i32.to_le_bytes());
        dib.extend_from_slice(&1u16.to_le_bytes());
        dib.extend_from_slice(&32u16.to_le_bytes());
        dib.extend_from_slice(&0u32.to_le_bytes());
        dib.extend_from_slice(&16u32.to_le_bytes());
        dib.extend_from_slice(&[0u8; 16]);
        // 4 pixels BGRA with alpha 0 (like GDI screenshots)
        dib.extend_from_slice(&[
            255, 0, 0, 0, // Blue
            0, 255, 0, 0, // Green
            0, 0, 255, 0, // Red
            255, 255, 255, 0, // White
        ]);
        let img = dib_to_png(&dib, "CF_DIB");
        assert!(img.is_ok());
        if let Ok(decoded) = img {
            assert_eq!(decoded.width, 2);
            assert_eq!(decoded.height, 2);
            assert!(!decoded.has_alpha);
            let roundtrip = png_to_dib(&decoded.png_bytes);
            assert!(roundtrip.is_ok());
        }
    }
}
