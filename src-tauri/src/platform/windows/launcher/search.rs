//! Local Windows Search catalog, via the built-in ADO recordset automation API.
use super::*;
use windows::{
    core::{w, Result, BSTR, GUID, PCWSTR},
    Win32::System::Variant::VARIANT,
};

// ItemPathDisplay may contain translated display names (e.g. 用户 instead of Users).
// The catalog returns unescaped file:C:/ paths, including spaces and literal '#'.
fn local_path(url: &str) -> Option<PathBuf> {
    let path = url.strip_prefix("file:")?;
    if !matches!(path.as_bytes(), [b'A'..=b'Z' | b'a'..=b'z', b':', b'/', ..]) {
        return None;
    }
    Some(path.replace('/', "\\").into())
}

fn statement(query: &str) -> String {
    let mut sql =
        String::from("SELECT TOP 100 System.ItemUrl FROM SystemIndex WHERE SCOPE='file:'");
    if query.trim().is_empty() {
        sql.push_str(" AND System.FileName='__desktop_tools_search_probe__'");
    }
    for word in query.split_whitespace().take(24) {
        sql.push_str(" AND System.FileName LIKE '%");
        for c in word.chars() {
            match c {
                '\'' => sql.push_str("''"),
                '%' | '_' | '[' => sql.push_str(&format!("[{c}]")),
                _ => sql.push(c),
            }
        }
        sql.push_str("%'");
    }
    sql
}

fn invoke(
    rs: &IDispatch,
    name: PCWSTR,
    flags: DISPATCH_FLAGS,
    args: &mut [VARIANT],
) -> Result<VARIANT> {
    let mut id = 0;
    let mut out = VARIANT::default();
    // Automation consumes positional arguments right to left.
    args.reverse();
    let params = DISPPARAMS {
        rgvarg: args.as_mut_ptr(),
        cArgs: args.len() as u32,
        ..Default::default()
    };
    unsafe {
        rs.GetIDsOfNames(&GUID::zeroed(), &name, 1, 0, &mut id)?;
        rs.Invoke(
            id,
            &GUID::zeroed(),
            0,
            flags,
            &params,
            Some(&mut out),
            None,
            None,
        )?;
    }
    Ok(out)
}

pub fn search_files(query: &str) -> Result<Vec<PathBuf>> {
    unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()? };
    let _apartment = Apartment;
    let rs: IDispatch = unsafe {
        CoCreateInstance(
            &CLSIDFromProgID(w!("ADODB.Recordset"))?,
            None,
            CLSCTX_INPROC_SERVER,
        )?
    };
    let connection = r#"Provider=Search.CollatorDSO;Extended Properties="Application=Windows";"#;
    invoke(
        &rs,
        w!("Open"),
        DISPATCH_METHOD,
        &mut [
            VARIANT::from(statement(query).as_str()),
            VARIANT::from(connection),
        ],
    )?;
    let end = invoke(&rs, w!("EOF"), DISPATCH_PROPERTYGET, &mut [])?;
    if query.trim().is_empty() || bool::try_from(&end)? {
        return Ok(Vec::new());
    }
    // GetString on a single column uses CR as the row delimiter, forbidden in Windows names.
    let value = invoke(&rs, w!("GetString"), DISPATCH_METHOD, &mut [])?;
    let paths = BSTR::try_from(&value)?.to_string();
    Ok(paths
        .split(['\r', '\n'])
        .filter_map(local_path)
        .take(100)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_native_catalog_paths() {
        assert_eq!(
            local_path("file:C:/Users/Test/图 #1%.png").as_deref(),
            Some(Path::new(r"C:\Users\Test\图 #1%.png"))
        );
        assert_eq!(local_path("file://server/remote"), None);
        assert_eq!(local_path("https://example.com/"), None);
    }
    #[test]
    fn names_are_literal() {
        assert!(statement("o'brien 10%_[1]").ends_with(
            " AND System.FileName LIKE '%o''brien%' AND System.FileName LIKE '%10[%][_][[]1]%'"
        ));
    }

    #[test]
    #[ignore = "requires a running Windows Search service"]
    fn system_catalog() -> Result<()> {
        assert!(search_files("")?.is_empty());
        let paths = search_files("calc")?;
        println!("Windows Search returned {} items", paths.len());
        assert!(paths.len() <= 100);
        assert!(paths.iter().all(|p| p.is_absolute()
            && p.file_name()
                .is_some_and(|name| name.to_string_lossy().to_lowercase().contains("calc"))));
        assert!(search_files("a84249cf0a564a748ce6cb26ec922aa1")?.is_empty());
        Ok(())
    }
}
