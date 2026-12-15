use crate::platform::windows::process::RawProcessRecord;

#[derive(Debug, Clone)]
pub struct ProcessIdentity {
    pub pid: u32,
    pub creation_time_100ns: Option<u64>,
    pub name: String,
    pub is_protected: bool,
    pub session_id: Option<u32>,
}

impl From<&RawProcessRecord> for ProcessIdentity {
    fn from(value: &RawProcessRecord) -> Self {
        Self {
            pid: value.pid,
            creation_time_100ns: value.creation_time_100ns,
            name: value.name.clone(),
            is_protected: value.is_protected,
            session_id: value.session_id,
        }
    }
}
