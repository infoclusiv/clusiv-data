use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use super::ItemImage;
use super::FlowPosition;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct Link {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub map_note_id: Option<String>,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub images: Vec<ItemImage>,
    #[serde(default)]
    pub comments: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Category {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    #[serde(default = "default_icon")]
    pub icon: String,
    #[serde(default)]
    pub links: Vec<Link>,
    #[serde(default)]
    pub notes: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub map_root_position: Option<FlowPosition>,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub map_archive_offsets: HashMap<String, FlowPosition>,
}

fn default_icon() -> String {
    "Carpeta".to_string()
}
