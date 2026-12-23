use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::time::Instant;

use chrono::Utc;
use serde_json::{json, Map, Value};
use tauri::{command, State};
use uuid::Uuid;

use crate::logging::{AppLoggerState, LogLevel};
use crate::models::item::{NoteDocument, NoteLink, NoteTask};
use crate::models::{
    AppData, Category, ConceptNode, Flow, FlowEdge, FlowNode, FlowPosition, Item, ItemImage, ItemType, Link,
    QuickText, QuickTextGroup, DEFAULT_HOME_TEXT, GENERAL_CATEGORY_ID, GENERAL_CATEGORY_NAME,
    SCHEMA_VERSION,
};

const CATEGORIES_KEY: &str = "__SYSTEM_CATEGORIES__";
const CONCEPT_NODES_KEY: &str = "__SYSTEM_CONCEPT_NODES__";
const FLOWS_KEY: &str = "__SYSTEM_FLOWS__";
const GLOBAL_FLOW_LINKED_NOTE_IDS_KEY: &str = "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__";
const GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS_KEY: &str = "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__";
const HOME_TEXT_KEY: &str = "__SYSTEM_HOME_TEXT__";
const QUICK_TEXTS_KEY: &str = "__SYSTEM_QUICK_TEXTS__";
const QUICK_TEXT_GROUPS_KEY: &str = "__SYSTEM_QUICK_TEXT_GROUPS__";
const SCHEMA_VERSION_KEY: &str = "__SCHEMA_VERSION__";
const TASKS_KEY: &str = "__SYSTEM_TASKS__";
const NOTE_TAGS_KEY: &str = "__SYSTEM_NOTE_TAGS__";

/// Export a user-selected attachment from the note editor. File contents
/// are never fetched from a URL; the UI sends only local, size-limited bytes.
#[tauri::command]
pub fn export_note_attachment(destination_path: String, bytes: Vec<u8>) -> Result<(), String> {
    if bytes.is_empty() || bytes.len() > 8 * 1024 * 1024 {
        return Err("El adjunto debe ocupar entre 1 byte y 8 MB.".to_owned());
    }
    let destination = std::path::Path::new(&destination_path);
    if !destination.is_absolute() || destination.file_name().is_none() {
        return Err("Selecciona una ruta válida para guardar el documento.".to_owned());
    }
    std::fs::write(destination, bytes)
        .map_err(|e| format!("No se pudo exportar el adjunto: {e}"))
}

fn workspace_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
}

fn executable_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|parent| parent.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn get_data_path() -> PathBuf {
    let workspace_path = workspace_root().join("data.json");
    if cfg!(debug_assertions) && workspace_path.exists() {
        return workspace_path;
    }
    executable_dir().join("data.json")
}

fn count_links(data: &AppData) -> usize {
    data.categories
        .values()
        .map(|category| category.links.len())
        .sum()
}

fn count_quick_texts(data: &AppData) -> usize {
    data.quick_texts.len()
}

fn count_flows(data: &AppData) -> usize {
    data.flows.len()
}

#[command]
pub fn load_data(logger: State<'_, AppLoggerState>) -> Result<AppData, String> {
    let started_at = Instant::now();
    let path = get_data_path();
    let path_label = path.to_string_lossy().to_string();

    logger.log_backend(
        LogLevel::Info,
        "commands::data",
        "load_data_started",
        "Loading application data from disk.",
        json!({
            "path": path_label,
            "exists": path.exists(),
        }),
    );

    if !path.exists() {
        let data = AppData::default_data();
        logger.log_backend(
            LogLevel::Warn,
            "commands::data",
            "load_data_missing_file",
            "Data file not found, using default dataset.",
            json!({
                "path": path.to_string_lossy().to_string(),
                "durationMs": started_at.elapsed().as_millis(),
                "categoryCount": data.categories.len(),
                "taskCount": data.tasks.len(),
                "linkCount": count_links(&data),
                "quickTextCount": count_quick_texts(&data),
                "flowCount": count_flows(&data),
            }),
        );
        return Ok(data);
    }

    let content = match std::fs::read_to_string(&path) {
        Ok(content) => content,
        Err(error) => {
            logger.log_backend(
                LogLevel::Error,
                "commands::data",
                "load_data_read_failed",
                "Failed to read application data from disk.",
                json!({
                    "path": path.to_string_lossy().to_string(),
                    "error": error.to_string(),
                    "durationMs": started_at.elapsed().as_millis(),
                }),
            );
            return Err(error.to_string());
        }
    };

    let raw_data: Value = match serde_json::from_str(&content) {
        Ok(value) => value,
        Err(error) => {
            let data = AppData::default_data();
            logger.log_backend(
                LogLevel::Warn,
                "commands::data",
                "load_data_parse_failed",
                "Data file is not valid JSON, using default dataset.",
                json!({
                    "path": path.to_string_lossy().to_string(),
                    "error": error.to_string(),
                    "bytes": content.len(),
                    "durationMs": started_at.elapsed().as_millis(),
                    "categoryCount": data.categories.len(),
                    "taskCount": data.tasks.len(),
                    "linkCount": count_links(&data),
                    "quickTextCount": count_quick_texts(&data),
                    "flowCount": count_flows(&data),
                }),
            );
            return Ok(data);
        }
    };

    let (data, changed) = normalize_data(raw_data);
    if changed {
        match serde_json::to_string_pretty(&data) {
            Ok(content) => {
                if let Err(error) = std::fs::write(&path, content) {
                    logger.log_backend(
                        LogLevel::Warn,
                        "commands::data",
                        "load_data_normalized_save_failed",
                        "Normalized data could not be written back to disk.",
                        json!({
                            "path": path.to_string_lossy().to_string(),
                            "error": error.to_string(),
                        }),
                    );
                }
            }
            Err(error) => logger.log_backend(
                LogLevel::Warn,
                "commands::data",
                "load_data_normalized_serialize_failed",
                "Normalized data could not be serialized for persistence.",
                json!({
                    "path": path.to_string_lossy().to_string(),
                    "error": error.to_string(),
                }),
            ),
        }
    }

    logger.log_backend(
        LogLevel::Info,
        "commands::data",
        "load_data_completed",
        "Application data loaded successfully.",
        json!({
            "path": path.to_string_lossy().to_string(),
            "normalized": changed,
            "durationMs": started_at.elapsed().as_millis(),
            "categoryCount": data.categories.len(),
            "taskCount": data.tasks.len(),
            "linkCount": count_links(&data),
            "quickTextCount": count_quick_texts(&data),
            "flowCount": count_flows(&data),
        }),
    );

    Ok(data)
}

#[command]
pub fn save_data(data: AppData, logger: State<'_, AppLoggerState>) -> Result<(), String> {
    let started_at = Instant::now();
    let path = get_data_path();
    let path_label = path.to_string_lossy().to_string();

    logger.log_backend(
        LogLevel::Info,
        "commands::data",
        "save_data_started",
        "Persisting application data to disk.",
        json!({
            "path": path_label,
            "categoryCount": data.categories.len(),
            "taskCount": data.tasks.len(),
            "linkCount": count_links(&data),
            "quickTextCount": count_quick_texts(&data),
            "flowCount": count_flows(&data),
        }),
    );

    let content = match serde_json::to_string_pretty(&data) {
        Ok(content) => content,
        Err(error) => {
            logger.log_backend(
                LogLevel::Error,
                "commands::data",
                "save_data_serialize_failed",
                "Failed to serialize application data.",
                json!({
                    "path": path.to_string_lossy().to_string(),
                    "error": error.to_string(),
                    "durationMs": started_at.elapsed().as_millis(),
                }),
            );
            return Err(error.to_string());
        }
    };

    if let Err(error) = std::fs::write(&path, &content) {
        logger.log_backend(
            LogLevel::Error,
            "commands::data",
            "save_data_write_failed",
            "Failed to write application data to disk.",
            json!({
                "path": path.to_string_lossy().to_string(),
                "error": error.to_string(),
                "bytes": content.len(),
                "durationMs": started_at.elapsed().as_millis(),
            }),
        );
        return Err(error.to_string());
    }

    logger.log_backend(
        LogLevel::Info,
        "commands::data",
        "save_data_completed",
        "Application data persisted successfully.",
        json!({
            "path": path.to_string_lossy().to_string(),
            "bytes": content.len(),
            "durationMs": started_at.elapsed().as_millis(),
            "categoryCount": data.categories.len(),
            "taskCount": data.tasks.len(),
            "linkCount": count_links(&data),
            "quickTextCount": count_quick_texts(&data),
            "flowCount": count_flows(&data),
        }),
    );

    Ok(())
}

fn normalize_data(raw: Value) -> (AppData, bool) {
    let Value::Object(mut root) = raw else {
        return (AppData::default_data(), true);
    };

    if !root.contains_key(CATEGORIES_KEY) || !root.contains_key(SCHEMA_VERSION_KEY) {
        return (migrate_legacy_data(Value::Object(root)), true);
    }

    let mut changed = false;
    let original_schema = root.get(SCHEMA_VERSION_KEY).and_then(Value::as_u64);

    let categories_value = root
        .remove(CATEGORIES_KEY)
        .unwrap_or_else(|| Value::Object(Map::new()));
    let home_text = normalize_home_text(root.remove(HOME_TEXT_KEY), &mut changed);
    let note_tags_value = root.remove(NOTE_TAGS_KEY);
    let quick_texts_value = match root.remove(QUICK_TEXTS_KEY) {
        Some(value) => value,
        None => {
            changed = true;
            Value::Array(Vec::new())
        }
    };
    let quick_text_groups_value = match root.remove(QUICK_TEXT_GROUPS_KEY) {
        Some(value) => value,
        None => {
            changed = true;
            Value::Array(Vec::new())
        }
    };
    let concept_nodes_value = match root.remove(CONCEPT_NODES_KEY) {
        Some(value) => value,
        None => {
            changed = true;
            Value::Array(Vec::new())
        }
    };
    let flows_value = match root.remove(FLOWS_KEY) {
        Some(value) => value,
        None => {
            changed = true;
            Value::Array(Vec::new())
        }
    };
    let global_flow_linked_note_ids_value = match root.remove(GLOBAL_FLOW_LINKED_NOTE_IDS_KEY) {
        Some(value) => value,
        None => {
            changed = true;
            Value::Array(Vec::new())
        }
    };
    let global_quick_text_linked_note_ids_value =
        match root.remove(GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS_KEY) {
            Some(value) => value,
            None => {
                changed = true;
                Value::Array(Vec::new())
            }
        };
    let tasks_value = root
        .remove(TASKS_KEY)
        .unwrap_or_else(|| Value::Array(Vec::new()));

    let mut categories = parse_categories(categories_value, &mut changed);
    let mut flows = parse_flows(flows_value, &mut changed);
    let concept_nodes = parse_concept_nodes(concept_nodes_value, &mut changed);
    let quick_text_groups = parse_quick_text_groups(quick_text_groups_value, &mut changed);
    let mut quick_texts = parse_quick_texts(quick_texts_value, &mut changed);

    if !categories.contains_key(GENERAL_CATEGORY_ID) {
        categories.insert(
            GENERAL_CATEGORY_ID.to_string(),
            build_category(
                GENERAL_CATEGORY_ID.to_string(),
                GENERAL_CATEGORY_NAME.to_string(),
                None,
                "Carpeta".to_string(),
                Vec::new(),
                String::new(),
            ),
        );
        changed = true;
    }

    if let Some(general_category) = categories.get_mut(GENERAL_CATEGORY_ID) {
        general_category.id = GENERAL_CATEGORY_ID.to_string();
        general_category.name = GENERAL_CATEGORY_NAME.to_string();
        general_category.parent_id = None;
    }

    let valid_category_ids: HashSet<String> = categories.keys().cloned().collect();

    for (category_id, category) in &mut categories {
        if category_id == GENERAL_CATEGORY_ID {
            category.parent_id = None;
            continue;
        }

        let parent_is_valid = category.parent_id.is_none()
            || category
                .parent_id
                .as_ref()
                .is_some_and(|parent_id| valid_category_ids.contains(parent_id));

        if !parent_is_valid {
            category.parent_id = Some(GENERAL_CATEGORY_ID.to_string());
            changed = true;
        }
    }

    let mut tasks = parse_items(tasks_value, &mut changed);
    let mut note_tags = normalize_tag_names(note_tags_value, usize::MAX, &mut changed);
    let mut known_tags: HashSet<String> = note_tags.iter().map(|tag| tag.to_lowercase()).collect();
    for item in &tasks {
        if !matches!(item.item_type, ItemType::Note) { continue; }
        for tag in &item.tags {
            if known_tags.insert(tag.to_lowercase()) {
                note_tags.push(tag.clone());
                changed = true;
            }
        }
    }
    for item in &mut tasks {
        if !valid_category_ids.contains(&item.category_id) {
            item.category_id = GENERAL_CATEGORY_ID.to_string();
            changed = true;
        }
    }

    let mut concept_nodes = concept_nodes;
    let mut seen_concept_ids = HashSet::new();
    concept_nodes.retain(|node| {
        let keep = valid_category_ids.contains(&node.category_id)
            && !node.id.trim().is_empty()
            && !node.title.trim().is_empty()
            && seen_concept_ids.insert(node.id.clone());
        if !keep { changed = true; }
        keep
    });
    let valid_concept_ids: HashSet<String> = concept_nodes.iter().map(|node| node.id.clone()).collect();
    let concept_categories: HashMap<String, String> = concept_nodes.iter()
        .map(|node| (node.id.clone(), node.category_id.clone()))
        .collect();
    for node in &mut concept_nodes {
        if let Some(parent_id) = &node.parent_id {
            if parent_id == &node.id
                || !valid_concept_ids.contains(parent_id)
                || concept_categories.get(parent_id) != Some(&node.category_id) {
                node.parent_id = None;
                changed = true;
            }
        }
    }
    // A malformed cycle cannot produce a usable concept map; break it deterministically.
    let parent_map: HashMap<String, Option<String>> = concept_nodes.iter()
        .map(|node| (node.id.clone(), node.parent_id.clone())).collect();
    for node in &mut concept_nodes {
        let mut visited = HashSet::from([node.id.clone()]);
        let mut cursor = node.parent_id.clone();
        while let Some(parent_id) = cursor {
            if !visited.insert(parent_id.clone()) {
                node.parent_id = None;
                changed = true;
                break;
            }
            cursor = parent_map.get(&parent_id).cloned().flatten();
        }
    }

    let valid_note_ids: HashSet<String> = tasks
        .iter()
        .filter(|item| matches!(item.item_type, ItemType::Note))
        .map(|item| item.id.clone())
        .collect();
    let valid_quick_text_group_ids: HashSet<String> = quick_text_groups
        .iter()
        .map(|group| group.id.clone())
        .collect();

    for quick_text in &mut quick_texts {
        let original_len = quick_text.group_ids.len();
        quick_text
            .group_ids
            .retain(|group_id| valid_quick_text_group_ids.contains(group_id));
        if quick_text.group_ids.len() != original_len {
            changed = true;
        }

        sync_legacy_quick_text_group_id(quick_text, &mut changed);
        let normalized_group_sort_orders = normalize_quick_text_group_sort_orders(
            Some(Value::Object(
                quick_text
                    .group_sort_orders
                    .iter()
                    .map(|(group_id, sort_order)| {
                        (group_id.clone(), Value::Number((*sort_order).into()))
                    })
                    .collect(),
            )),
            &quick_text.group_ids,
            quick_text.sort_order,
            &mut changed,
        );

        if quick_text.group_sort_orders != normalized_group_sort_orders {
            quick_text.group_sort_orders = normalized_group_sort_orders;
            changed = true;
        }
    }

    for node in &mut concept_nodes {
        node.linked_note_ids = filter_known_note_ids(
            dedupe_string_values(std::mem::take(&mut node.linked_note_ids), &mut changed),
            &valid_note_ids,
            &mut changed,
        );
        if node.color.is_empty() { node.color = "emerald".to_string(); changed = true; }
        if node.icon.is_empty() { node.icon = "Layers".to_string(); changed = true; }
        let old_count = node.note_positions.len();
        let linked: HashSet<_> = node.linked_note_ids.iter().cloned().collect();
        let group_ids = dedupe_string_values(std::mem::take(&mut node.group_note_ids), &mut changed);
        node.group_note_ids = filter_known_note_ids(group_ids, &linked, &mut changed);
        let archived_ids = dedupe_string_values(std::mem::take(&mut node.archived_note_ids), &mut changed);
        node.archived_note_ids = filter_known_note_ids(archived_ids, &linked, &mut changed);
        node.note_positions.retain(|note_id, _| linked.contains(note_id));
        if node.note_positions.len() != old_count { changed = true; }
    }

    let linked_parents: HashMap<_, _> = concept_nodes.iter()
        .map(|node| (node.id.clone(), (node.is_group, node.linked_note_ids.clone())))
        .collect();
    for node in &mut concept_nodes {
        let Some(note_id) = &node.parent_note_id else { continue };
        let owner = node.parent_id.as_ref().and_then(|id| linked_parents.get(id));
        if !owner.is_some_and(|(_, note_ids)| note_ids.contains(note_id)) {
            node.parent_note_id = None;
            if owner.is_some_and(|(is_group, _)| *is_group) { node.parent_id = None; }
            changed = true;
        }
    }

    for flow in &mut flows {
        if let Some(category_id) = flow.category_id.as_ref() {
            if !valid_category_ids.contains(category_id) {
                flow.category_id = Some(GENERAL_CATEGORY_ID.to_string());
                changed = true;
            }
        }

        flow.linked_note_ids = filter_known_note_ids(
            dedupe_string_values(std::mem::take(&mut flow.linked_note_ids), &mut changed),
            &valid_note_ids,
            &mut changed,
        );

        for node in &mut flow.nodes {
            node.linked_note_ids = filter_known_note_ids(
                dedupe_string_values(std::mem::take(&mut node.linked_note_ids), &mut changed),
                &valid_note_ids,
                &mut changed,
            );
        }
    }

    let global_flow_linked_note_ids = filter_known_note_ids(
        dedupe_string_values(
            string_array_value(Some(global_flow_linked_note_ids_value), &mut changed),
            &mut changed,
        ),
        &valid_note_ids,
        &mut changed,
    );
    let global_quick_text_linked_note_ids = filter_known_note_ids(
        dedupe_string_values(
            string_array_value(Some(global_quick_text_linked_note_ids_value), &mut changed),
            &mut changed,
        ),
        &valid_note_ids,
        &mut changed,
    );

    if original_schema != Some(SCHEMA_VERSION as u64) {
        changed = true;
    }

    (
        AppData {
            schema_version: SCHEMA_VERSION,
            home_text,
            categories,
            tasks,
            note_tags,
            quick_texts,
            quick_text_groups,
            flows,
            concept_nodes,
            global_flow_linked_note_ids,
            global_quick_text_linked_note_ids,
        },
        changed,
    )
}

fn migrate_legacy_data(raw: Value) -> AppData {
    let Value::Object(mut root) = raw else {
        return AppData::default_data();
    };

    let tasks_value = root
        .remove(TASKS_KEY)
        .unwrap_or_else(|| Value::Array(Vec::new()));

    let mut new_data = AppData::default_data();
    let mut legacy_name_to_id: HashMap<String, String> = HashMap::from([(
        GENERAL_CATEGORY_NAME.to_string(),
        GENERAL_CATEGORY_ID.to_string(),
    )]);

    let mut legacy_general_payload: Option<Map<String, Value>> = None;
    let mut legacy_categories: Vec<(String, Map<String, Value>)> = Vec::new();

    for (key, value) in root {
        if key.starts_with("__") {
            continue;
        }

        let Value::Object(payload) = value else {
            continue;
        };

        if key.trim().eq_ignore_ascii_case(GENERAL_CATEGORY_NAME) {
            legacy_general_payload = Some(payload);
        } else {
            legacy_categories.push((key, payload));
        }
    }

    if let Some(payload) = legacy_general_payload {
        if let Some(general_category) = new_data.categories.get_mut(GENERAL_CATEGORY_ID) {
            general_category.icon = string_from_map(&payload, "icon", "Carpeta");
            general_category.links = links_from_map(&payload, "links");
            general_category.notes = string_from_map(&payload, "notes", "");
        }
    }

    for (legacy_name, payload) in legacy_categories {
        let existing_ids: HashSet<String> = new_data.categories.keys().cloned().collect();
        let category_id = generate_unique_category_id(&existing_ids);

        new_data.categories.insert(
            category_id.clone(),
            build_category(
                category_id.clone(),
                legacy_name.clone(),
                Some(GENERAL_CATEGORY_ID.to_string()),
                string_from_map(&payload, "icon", "Carpeta"),
                links_from_map(&payload, "links"),
                string_from_map(&payload, "notes", ""),
            ),
        );

        legacy_name_to_id.insert(legacy_name, category_id);
    }

    let legacy_tasks = root_tasks(
        tasks_value,
        &mut new_data.categories,
        &mut legacy_name_to_id,
    );
    new_data.tasks = legacy_tasks;
    new_data
}

fn root_tasks(
    tasks_value: Value,
    categories: &mut HashMap<String, Category>,
    legacy_name_to_id: &mut HashMap<String, String>,
) -> Vec<Item> {
    let Value::Array(items) = tasks_value else {
        return Vec::new();
    };

    let mut migrated_tasks = Vec::new();

    for value in items {
        let Value::Object(mut item_map) = value else {
            continue;
        };

        let legacy_category_name = item_map
            .remove("category")
            .and_then(|value| value.as_str().map(str::to_string));

        if let Some(category_name) = &legacy_category_name {
            if !legacy_name_to_id.contains_key(category_name) {
                let existing_ids: HashSet<String> = categories.keys().cloned().collect();
                let category_id = generate_unique_category_id(&existing_ids);
                categories.insert(
                    category_id.clone(),
                    build_category(
                        category_id.clone(),
                        category_name.clone(),
                        Some(GENERAL_CATEGORY_ID.to_string()),
                        "Carpeta".to_string(),
                        Vec::new(),
                        String::new(),
                    ),
                );
                legacy_name_to_id.insert(category_name.clone(), category_id);
            }
        }

        let mut changed = false;
        let mut item = item_from_value(Value::Object(item_map), &mut changed);
        item.category_id = legacy_category_name
            .as_ref()
            .and_then(|name| legacy_name_to_id.get(name).cloned())
            .unwrap_or_else(|| GENERAL_CATEGORY_ID.to_string());
        migrated_tasks.push(item);
    }

    migrated_tasks
}

fn parse_categories(value: Value, changed: &mut bool) -> HashMap<String, Category> {
    let Value::Object(entries) = value else {
        *changed = true;
        return HashMap::new();
    };

    entries
        .into_iter()
        .map(|(category_id, category_value)| {
            let category = category_from_value(category_id.clone(), category_value, changed);
            (category_id, category)
        })
        .collect()
}

fn parse_items(value: Value, changed: &mut bool) -> Vec<Item> {
    let Value::Array(items) = value else {
        *changed = true;
        return Vec::new();
    };

    items
        .into_iter()
        .map(|item| item_from_value(item, changed))
        .collect()
}

fn parse_quick_texts(value: Value, changed: &mut bool) -> Vec<QuickText> {
    let Value::Array(entries) = value else {
        *changed = true;
        return Vec::new();
    };

    entries
        .into_iter()
        .enumerate()
        .map(|(index, entry)| quick_text_from_value(entry, index as i32 + 1, changed))
        .collect()
}

fn parse_quick_text_groups(value: Value, changed: &mut bool) -> Vec<QuickTextGroup> {
    let Value::Array(entries) = value else {
        *changed = true;
        return Vec::new();
    };

    let mut groups: Vec<QuickTextGroup> = entries
        .into_iter()
        .enumerate()
        .map(|(index, entry)| quick_text_group_from_value(entry, index as i32 + 1, changed))
        .collect();

    groups.sort_by_key(|group| group.sort_order);
    groups
}

fn parse_flows(value: Value, changed: &mut bool) -> Vec<Flow> {
    let Value::Array(entries) = value else {
        *changed = true;
        return Vec::new();
    };

    entries
        .into_iter()
        .map(|entry| flow_from_value(entry, changed))
        .collect()
}

fn category_from_value(category_id: String, value: Value, changed: &mut bool) -> Category {
    let Value::Object(mut map) = value else {
        *changed = true;
        return build_category(
            category_id.clone(),
            if category_id == GENERAL_CATEGORY_ID {
                GENERAL_CATEGORY_NAME.to_string()
            } else {
                "Sin nombre".to_string()
            },
            None,
            "Carpeta".to_string(),
            Vec::new(),
            String::new(),
        );
    };

    let id = match map.remove("id") {
        Some(Value::String(value)) => value,
        Some(_) => {
            *changed = true;
            category_id.clone()
        }
        None => category_id.clone(),
    };
    let name = match map.remove("name") {
        Some(Value::String(value)) => value,
        Some(_) => {
            *changed = true;
            default_category_name(&category_id)
        }
        None => default_category_name(&category_id),
    };
    let parent_id = optional_string_value(map.remove("parent_id"), changed);
    let icon = string_value(map.remove("icon"), "Carpeta", changed);
    if map.remove("type").is_some() {
        *changed = true;
    }
    let links = links_value(map.remove("links"), changed);
    let notes = string_value(map.remove("notes"), "", changed);

    let mut category = build_category(id, name, parent_id, icon, links, notes);
    category.map_root_position = match map.remove("map_root_position") {
        Some(value @ Value::Object(_)) => Some(flow_position_from_value(Some(value), changed)),
        Some(Value::Null) | None => None,
        Some(_) => {
            *changed = true;
            None
        }
    };
    category.map_archive_offsets = match map.remove("map_archive_offsets") {
        Some(Value::Object(offsets)) => offsets.into_iter().filter_map(|(key, value)| {
            if key.trim().is_empty() { *changed = true; return None; }
            match value {
                value @ Value::Object(_) => Some((key, flow_position_from_value(Some(value), changed))),
                _ => { *changed = true; None },
            }
        }).collect(),
        Some(Value::Null) | None => HashMap::new(),
        Some(_) => { *changed = true; HashMap::new() },
    };
    category
}

fn item_from_value(value: Value, changed: &mut bool) -> Item {
    let Value::Object(mut map) = value else {
        *changed = true;
        return Item {
            id: Uuid::new_v4().to_string(),
            title: String::new(),
            comment: String::new(),
            images: Vec::new(),
            links: Vec::new(),
            documents: Vec::new(),
            note_tasks: Vec::new(),
            tags: Vec::new(),
            item_type: ItemType::Task,
            done: false,
            category_id: GENERAL_CATEGORY_ID.to_string(),
        };
    };

    let id = string_value(map.remove("id"), "", changed);
    let title = string_value(map.remove("title"), "", changed);
    let comment = string_value(map.remove("comment"), "", changed);
    let images = item_images_value(map.remove("images"), changed);
    let links = note_links_value(map.remove("links"), changed);
    let documents = note_documents_value(map.remove("documents"), changed);
    let tags = normalize_item_tags(map.remove("tags"), changed);
    let item_type = item_type_value(map.remove("type"), changed);
    let note_tasks = note_tasks_value(map.remove("note_tasks"), changed);
    let done = bool_value(map.remove("done"), false, changed);
    let category_id = string_value(map.remove("category_id"), GENERAL_CATEGORY_ID, changed);

    Item {
        id: if id.is_empty() {
            *changed = true;
            Uuid::new_v4().to_string()
        } else {
            id
        },
        title,
        comment,
        images,
        links: if matches!(item_type, ItemType::Note) { links } else { Vec::new() },
        documents: if matches!(item_type, ItemType::Note) { documents } else { Vec::new() },
        note_tasks: if matches!(item_type, ItemType::Note) { note_tasks } else { Vec::new() },
        tags: if matches!(item_type, ItemType::Note) { tags } else { Vec::new() },
        item_type,
        done,
        category_id,
    }
}

fn build_category(
    id: String,
    name: String,
    parent_id: Option<String>,
    icon: String,
    links: Vec<Link>,
    notes: String,
) -> Category {
    Category {
        id,
        name,
        parent_id,
        icon,
        links,
        notes,
        map_root_position: None,
        map_archive_offsets: HashMap::new(),
    }
}

fn default_category_name(category_id: &str) -> String {
    if category_id == GENERAL_CATEGORY_ID {
        GENERAL_CATEGORY_NAME.to_string()
    } else {
        "Sin nombre".to_string()
    }
}

fn normalize_home_text(value: Option<Value>, changed: &mut bool) -> String {
    if value.is_none() {
        *changed = true;
        return DEFAULT_HOME_TEXT.to_string();
    }

    string_value(value, DEFAULT_HOME_TEXT, changed)
}

fn string_value(value: Option<Value>, default: &str, changed: &mut bool) -> String {
    match value {
        Some(Value::String(value)) => value,
        Some(_) => {
            *changed = true;
            default.to_string()
        }
        None => default.to_string(),
    }
}

fn optional_string_value(value: Option<Value>, changed: &mut bool) -> Option<String> {
    match value {
        Some(Value::String(value)) => Some(value),
        Some(Value::Null) | None => None,
        Some(_) => {
            *changed = true;
            None
        }
    }
}

fn bool_value(value: Option<Value>, default: bool, changed: &mut bool) -> bool {
    match value {
        Some(Value::Bool(value)) => value,
        Some(_) => {
            *changed = true;
            default
        }
        None => default,
    }
}

fn i32_value(value: Option<Value>, default: i32, changed: &mut bool) -> i32 {
    match value {
        Some(Value::Number(number)) => match number.as_i64() {
            Some(value) => match i32::try_from(value) {
                Ok(value) => value,
                Err(_) => {
                    *changed = true;
                    default
                }
            },
            None => {
                *changed = true;
                default
            }
        },
        Some(_) => {
            *changed = true;
            default
        }
        None => default,
    }
}

fn item_type_value(value: Option<Value>, changed: &mut bool) -> ItemType {
    match value {
        Some(Value::String(value)) if value == "note" => ItemType::Note,
        Some(Value::String(value)) if value == "task" => ItemType::Task,
        Some(Value::String(_)) => {
            *changed = true;
            ItemType::Task
        }
        Some(_) => {
            *changed = true;
            ItemType::Task
        }
        None => ItemType::Task,
    }
}

fn string_array_value(value: Option<Value>, changed: &mut bool) -> Vec<String> {
    match value {
        Some(Value::Array(values)) => values
            .into_iter()
            .filter_map(|value| match value {
                Value::String(value) if !value.is_empty() => Some(value),
                Value::String(_) => {
                    *changed = true;
                    None
                }
                _ => {
                    *changed = true;
                    None
                }
            })
            .collect(),
        Some(_) => {
            *changed = true;
            Vec::new()
        }
        None => Vec::new(),
    }
}

fn normalize_item_tags(value: Option<Value>, changed: &mut bool) -> Vec<String> {
    normalize_tag_names(value, 30, changed)
}

fn normalize_tag_names(value: Option<Value>, limit: usize, changed: &mut bool) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for entry in string_array_value(value, changed) {
        let tag = entry.split_whitespace().collect::<Vec<_>>().join(" ");
        let tag: String = tag.chars().take(48).collect();
        if tag != entry { *changed = true; }
        if tag.is_empty() || !seen.insert(tag.to_lowercase()) { *changed = true; continue; }
        result.push(tag);
        if result.len() == limit { break; }
    }
    result
}

fn dedupe_string_values(values: Vec<String>, changed: &mut bool) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut deduped = Vec::new();

    for value in values {
        if seen.insert(value.clone()) {
            deduped.push(value);
        } else {
            *changed = true;
        }
    }

    deduped
}

fn normalize_quick_text_group_ids(
    group_ids_value: Option<Value>,
    legacy_group_id: Option<String>,
    changed: &mut bool,
) -> Vec<String> {
    let mut group_ids = Vec::new();

    match group_ids_value {
        Some(Value::Array(values)) => {
            for value in values {
                match value {
                    Value::String(entry) => {
                        let trimmed_entry = entry.trim();
                        if trimmed_entry.is_empty() {
                            *changed = true;
                            continue;
                        }

                        group_ids.push(trimmed_entry.to_string());
                    }
                    _ => *changed = true,
                }
            }
        }
        Some(_) => *changed = true,
        None => {}
    }

    if let Some(group_id) = legacy_group_id {
        let trimmed_group_id = group_id.trim();
        if trimmed_group_id.is_empty() {
            *changed = true;
        } else {
            group_ids.push(trimmed_group_id.to_string());
        }
    }

    dedupe_string_values(group_ids, changed)
}

fn sync_legacy_quick_text_group_id(quick_text: &mut QuickText, changed: &mut bool) {
    let next_group_id = quick_text.group_ids.first().cloned();
    if quick_text.group_id != next_group_id {
        quick_text.group_id = next_group_id;
        *changed = true;
    }
}

fn flow_category_id_value(value: Option<Value>, changed: &mut bool) -> Option<String> {
    match value {
        Some(Value::Null) => None,
        Some(Value::String(value)) => {
            if value.trim().is_empty() {
                *changed = true;
                Some(GENERAL_CATEGORY_ID.to_string())
            } else {
                Some(value)
            }
        }
        Some(_) => {
            *changed = true;
            Some(GENERAL_CATEGORY_ID.to_string())
        }
        None => Some(GENERAL_CATEGORY_ID.to_string()),
    }
}

fn normalize_quick_text_group_sort_orders(
    group_sort_orders_value: Option<Value>,
    group_ids: &[String],
    fallback_sort_order: i32,
    changed: &mut bool,
) -> HashMap<String, i32> {
    let mut parsed_group_sort_orders = HashMap::new();

    match group_sort_orders_value {
        Some(Value::Object(entries)) => {
            for (group_id, value) in entries {
                if !group_ids.contains(&group_id) {
                    *changed = true;
                    continue;
                }

                if parsed_group_sort_orders.contains_key(&group_id) {
                    *changed = true;
                    continue;
                }

                match value {
                    Value::Number(number) => {
                        if let Some(sort_order) = number.as_i64() {
                            parsed_group_sort_orders.insert(group_id, sort_order as i32);
                        } else if let Some(sort_order) = number.as_f64() {
                            if sort_order.is_finite() {
                                parsed_group_sort_orders.insert(group_id, sort_order.round() as i32);
                                *changed = true;
                            } else {
                                *changed = true;
                            }
                        } else {
                            *changed = true;
                        }
                    }
                    _ => *changed = true,
                }
            }
        }
        Some(_) => *changed = true,
        None => {}
    }

    let mut normalized_group_sort_orders = HashMap::new();
    for group_id in group_ids {
        let sort_order = parsed_group_sort_orders
            .remove(group_id)
            .unwrap_or_else(|| {
                *changed = true;
                fallback_sort_order
            });
        normalized_group_sort_orders.insert(group_id.clone(), sort_order);
    }

    normalized_group_sort_orders
}

fn filter_known_note_ids(
    mut note_ids: Vec<String>,
    valid_note_ids: &HashSet<String>,
    changed: &mut bool,
) -> Vec<String> {
    let original_len = note_ids.len();
    note_ids.retain(|note_id| valid_note_ids.contains(note_id));
    if note_ids.len() != original_len {
        *changed = true;
    }
    note_ids
}

fn links_value(value: Option<Value>, changed: &mut bool) -> Vec<Link> {
    match value {
        Some(Value::Array(values)) => values.into_iter().map(|value| link_from_value(value, changed)).collect(),
        Some(_) => {
            *changed = true;
            Vec::new()
        }
        None => Vec::new(),
    }
}

fn item_images_value(value: Option<Value>, changed: &mut bool) -> Vec<ItemImage> {
    match value {
        Some(Value::Array(values)) => values
            .into_iter()
            .map(|value| item_image_from_value(value, changed))
            .collect(),
        Some(_) => {
            *changed = true;
            Vec::new()
        }
        None => Vec::new(),
    }
}

fn note_links_value(value: Option<Value>, changed: &mut bool) -> Vec<NoteLink> {
    let Some(value) = value else { return Vec::new() };
    let Value::Array(values) = value else { *changed = true; return Vec::new() };
    let mut seen = HashSet::new();
    values.into_iter().enumerate().filter_map(|(index, value)| {
        let Value::Object(mut entry) = value else { *changed = true; return None };
        let url = string_value(entry.remove("url"), "", changed);
        if !(url.starts_with("https://") || url.starts_with("http://")) { *changed = true; return None; }
        let id = string_value(entry.remove("id"), &format!("link-{index}"), changed);
        if !seen.insert(id.clone()) { *changed = true; return None; }
        Some(NoteLink {
            id,
            title: string_value(entry.remove("title"), "", changed),
            url,
        })
    }).collect()
}

fn note_documents_value(value: Option<Value>, changed: &mut bool) -> Vec<NoteDocument> {
    let Some(value) = value else { return Vec::new() };
    let Value::Array(values) = value else { *changed = true; return Vec::new() };
    let mut seen = HashSet::new();
    values.into_iter().enumerate().filter_map(|(index, value)| {
        let Value::Object(mut entry) = value else { *changed = true; return None };
        let data_url = string_value(entry.remove("data_url"), "", changed);
        if !data_url.starts_with("data:") || !data_url.contains(";base64,") {
            *changed = true;
            return None;
        }
        let id = string_value(entry.remove("id"), &format!("document-{index}"), changed);
        if !seen.insert(id.clone()) { *changed = true; return None; }
        Some(NoteDocument {
            id,
            name: string_value(entry.remove("name"), "Documento", changed),
            mime_type: string_value(entry.remove("mime_type"), "application/octet-stream", changed),
            data_url,
        })
    }).collect()
}

fn note_tasks_value(value: Option<Value>, changed: &mut bool) -> Vec<NoteTask> {
    let Some(value) = value else {
        return Vec::new();
    };
    let Value::Array(values) = value else {
        *changed = true;
        return Vec::new();
    };
    let mut seen = HashSet::new();
    values
        .into_iter()
        .enumerate()
        .filter_map(|(index, value)| {
            let Value::Object(mut entry) = value else {
                *changed = true;
                return None;
            };
            let raw_title = string_value(entry.remove("title"), "", changed);
            let title = raw_title.trim();
            if title.is_empty() {
                *changed = true;
                return None;
            }
            *changed |= title != raw_title;
            let id = string_value(entry.remove("id"), "", changed);
            let id = if id.trim().is_empty() {
                *changed = true;
                format!("note-task-{index}")
            } else {
                id
            };
            if !seen.insert(id.clone()) {
                *changed = true;
                return None;
            }
            Some(NoteTask {
                id,
                title: title.to_owned(),
                done: bool_value(entry.remove("done"), false, changed),
            })
        })
        .collect()
}

fn link_from_value(value: Value, changed: &mut bool) -> Link {
    let Value::Object(mut map) = value else {
        *changed = true;
        return Link {
            map_note_id: None,
            title: String::new(),
            url: String::new(),
            images: Vec::new(),
            comments: String::new(),
        };
    };

    Link {
        map_note_id: map.remove("map_note_id").and_then(|v| v.as_str().map(str::to_owned)),
        title: string_value(map.remove("title"), "", changed),
        url: string_value(map.remove("url"), "", changed),
        images: item_images_value(map.remove("images"), changed),
        comments: string_value(map.remove("comments"), "", changed),
    }
}

fn item_image_from_value(value: Value, changed: &mut bool) -> ItemImage {
    let Value::Object(mut map) = value else {
        *changed = true;
        return ItemImage {
            id: Uuid::new_v4().to_string(),
            data_url: String::new(),
            name: "Imagen".to_string(),
        };
    };

    let id = string_value(map.remove("id"), "", changed);

    ItemImage {
        id: if id.is_empty() {
            *changed = true;
            Uuid::new_v4().to_string()
        } else {
            id
        },
        data_url: string_value(map.remove("data_url"), "", changed),
        name: string_value(map.remove("name"), "Imagen", changed),
    }
}

fn quick_text_from_value(value: Value, fallback_index: i32, changed: &mut bool) -> QuickText {
    let Value::Object(mut map) = value else {
        *changed = true;
        return QuickText {
            id: Uuid::new_v4().to_string(),
            title: String::new(),
            content: String::new(),
            group_ids: Vec::new(),
            group_id: None,
            sort_order: fallback_index,
            group_sort_orders: HashMap::new(),
        };
    };

    let id = string_value(map.remove("id"), "", changed);
    let group_id = string_value(map.remove("group_id"), "", changed);
    let mut quick_text = QuickText {
        id: if id.is_empty() {
            *changed = true;
            Uuid::new_v4().to_string()
        } else {
            id
        },
        title: string_value(map.remove("title"), "", changed),
        content: string_value(map.remove("content"), "", changed),
        group_ids: normalize_quick_text_group_ids(
            map.remove("group_ids"),
            if group_id.trim().is_empty() {
                None
            } else {
                Some(group_id)
            },
            changed,
        ),
        group_id: None,
        sort_order: i32_value(map.remove("sort_order"), fallback_index, changed),
        group_sort_orders: HashMap::new(),
    };

    quick_text.group_sort_orders = normalize_quick_text_group_sort_orders(
        map.remove("group_sort_orders"),
        &quick_text.group_ids,
        quick_text.sort_order,
        changed,
    );

    sync_legacy_quick_text_group_id(&mut quick_text, changed);
    quick_text
}

fn quick_text_group_from_value(
    value: Value,
    fallback_index: i32,
    changed: &mut bool,
) -> QuickTextGroup {
    let Value::Object(mut map) = value else {
        *changed = true;
        let now = Utc::now().to_rfc3339();
        return QuickTextGroup {
            id: format!("quick-text-group-{fallback_index}"),
            name: "Sin nombre".to_string(),
            description: String::new(),
            sort_order: fallback_index,
            created_at: now.clone(),
            updated_at: now,
        };
    };

    let id = string_value(map.remove("id"), "", changed);
    let name = string_value(map.remove("name"), "", changed);
    let created_at = string_value(map.remove("created_at"), "", changed);
    let updated_at = string_value(map.remove("updated_at"), "", changed);
    let now = Utc::now().to_rfc3339();

    QuickTextGroup {
        id: if id.trim().is_empty() {
            *changed = true;
            format!("quick-text-group-{fallback_index}")
        } else {
            id
        },
        name: if name.trim().is_empty() {
            *changed = true;
            "Sin nombre".to_string()
        } else {
            name
        },
        description: string_value(map.remove("description"), "", changed),
        sort_order: i32_value(map.remove("sort_order"), fallback_index, changed),
        created_at: if created_at.trim().is_empty() {
            *changed = true;
            now.clone()
        } else {
            created_at
        },
        updated_at: if updated_at.trim().is_empty() {
            *changed = true;
            now
        } else {
            updated_at
        },
    }
}

fn parse_concept_nodes(value: Value, changed: &mut bool) -> Vec<ConceptNode> {
    let Value::Array(values) = value else {
        *changed = true;
        return Vec::new();
    };
    values.into_iter().filter_map(|value| {
        let Value::Object(mut map) = value else {
            *changed = true;
            return None;
        };
        Some(ConceptNode {
            id: string_value(map.remove("id"), "", changed),
            category_id: string_value(map.remove("category_id"), "", changed),
            parent_id: flow_category_id_value(map.remove("parent_id"), changed),
            parent_note_id: map.remove("parent_note_id")
                .and_then(|value| flow_category_id_value(Some(value), changed)),
            title: string_value(map.remove("title"), "", changed),
            color: string_value(map.remove("color"), "emerald", changed),
            icon: string_value(map.remove("icon"), "Layers", changed),
            linked_note_ids: string_array_value(map.remove("linked_note_ids"), changed),
            archived: map.remove("archived").and_then(|value| value.as_bool()).unwrap_or(false),
            archived_note_ids: map.remove("archived_note_ids")
                .map(|value| string_array_value(Some(value), changed)).unwrap_or_default(),
            group_note_ids: map.remove("group_note_ids")
                .map(|value| string_array_value(Some(value), changed)).unwrap_or_default(),
            is_group: map.remove("is_group").and_then(|value| value.as_bool()).unwrap_or(false),
            group_member_keys: map.remove("group_member_keys").filter(Value::is_array)
                .map(|value| string_array_value(Some(value), changed)),
            group_title: map.remove("group_title").and_then(|value| value.as_str().map(str::to_owned)),
            primary_note_id: flow_category_id_value(map.remove("primary_note_id"), changed),
            position: match map.remove("position") {
                Some(Value::Object(map)) => Some(flow_position_from_value(Some(Value::Object(map)), changed)),
                Some(Value::Null) | None => None,
                Some(_) => { *changed = true; None },
            },
            note_positions: match map.remove("note_positions") {
                Some(Value::Object(positions)) => positions.into_iter()
                    .filter_map(|(note_id, value)| {
                        if let Value::Object(point) = value {
                            Some((note_id, flow_position_from_value(Some(Value::Object(point)), changed)))
                        } else {
                            *changed = true;
                            None
                        }
                    }).collect(),
                Some(Value::Null) | None => HashMap::new(),
                Some(_) => { *changed = true; HashMap::new() },
            },
            width: match map.remove("width") {
                Some(Value::Number(number)) => match number.as_i64() {
                    Some(value) => {
                        let constrained = value.clamp(120, 520);
                        if constrained != value { *changed = true; }
                        Some(constrained as i32)
                    },
                    None => { *changed = true; None },
                },
                None | Some(Value::Null) => None,
                Some(_) => { *changed = true; None },
            },
        })
    }).collect()
}

fn flow_from_value(value: Value, changed: &mut bool) -> Flow {
    let Value::Object(mut map) = value else {
        *changed = true;
        return Flow::default();
    };

    if map.remove("description").is_some() {
        *changed = true;
    }

    if map.remove("status").is_some() {
        *changed = true;
    }

    Flow {
        id: string_value(map.remove("id"), "", changed),
        category_id: flow_category_id_value(map.remove("category_id"), changed),
        title: string_value(map.remove("title"), "", changed),
        comments: string_value(map.remove("comments"), "", changed),
        linked_note_ids: string_array_value(map.remove("linked_note_ids"), changed),
        nodes: flow_nodes_value(map.remove("nodes"), changed),
        edges: flow_edges_value(map.remove("edges"), changed),
        created_at: string_value(map.remove("created_at"), "", changed),
        updated_at: string_value(map.remove("updated_at"), "", changed),
    }
}

fn flow_nodes_value(value: Option<Value>, changed: &mut bool) -> Vec<FlowNode> {
    match value {
        Some(Value::Array(values)) => values
            .into_iter()
            .map(|value| flow_node_from_value(value, changed))
            .collect(),
        Some(_) => {
            *changed = true;
            Vec::new()
        }
        None => Vec::new(),
    }
}

fn flow_edges_value(value: Option<Value>, changed: &mut bool) -> Vec<FlowEdge> {
    match value {
        Some(Value::Array(values)) => values
            .into_iter()
            .map(|value| flow_edge_from_value(value, changed))
            .collect(),
        Some(_) => {
            *changed = true;
            Vec::new()
        }
        None => Vec::new(),
    }
}

fn flow_node_from_value(value: Value, changed: &mut bool) -> FlowNode {
    let Value::Object(mut map) = value else {
        *changed = true;
        return FlowNode::default();
    };

    if map.remove("subtitle").is_some() {
        *changed = true;
    }

    FlowNode {
        id: string_value(map.remove("id"), "", changed),
        r#type: string_value(map.remove("type"), "process", changed),
        title: string_value(map.remove("title"), "", changed),
        description: string_value(map.remove("description"), "", changed),
        comments: string_value(map.remove("comments"), "", changed),
        linked_note_ids: string_array_value(map.remove("linked_note_ids"), changed),
        position: flow_position_from_value(map.remove("position"), changed),
    }
}

fn flow_edge_from_value(value: Value, changed: &mut bool) -> FlowEdge {
    let Value::Object(mut map) = value else {
        *changed = true;
        return FlowEdge::default();
    };

    FlowEdge {
        id: string_value(map.remove("id"), "", changed),
        source: string_value(map.remove("source"), "", changed),
        target: string_value(map.remove("target"), "", changed),
        label: string_value(map.remove("label"), "", changed),
    }
}

fn flow_position_from_value(value: Option<Value>, changed: &mut bool) -> FlowPosition {
    let Some(value) = value else {
        return FlowPosition::default();
    };

    let Value::Object(mut map) = value else {
        *changed = true;
        return FlowPosition::default();
    };

    FlowPosition {
        x: i32_value(map.remove("x"), 0, changed),
        y: i32_value(map.remove("y"), 0, changed),
    }
}

fn string_from_map(map: &Map<String, Value>, key: &str, default: &str) -> String {
    map.get(key)
        .and_then(Value::as_str)
        .unwrap_or(default)
        .to_string()
}

fn links_from_map(map: &Map<String, Value>, key: &str) -> Vec<Link> {
    map.get(key)
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(|value| {
                    let entry = value.as_object()?;
                    Some(Link {
                        map_note_id: None,
                        title: entry
                            .get("title")
                            .and_then(Value::as_str)
                            .unwrap_or_default()
                            .to_string(),
                        url: entry
                            .get("url")
                            .and_then(Value::as_str)
                            .unwrap_or_default()
                            .to_string(),
                        images: Vec::new(),
                        comments: String::new(),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

pub fn generate_unique_category_id(existing_ids: &HashSet<String>) -> String {
    loop {
        let id = format!("cat_{}", &Uuid::new_v4().simple().to_string()[..10]);
        if !existing_ids.contains(&id) {
            return id;
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn note_tag_catalog_survives_roundtrip_without_assignments() {
        let mut data = AppData::default_data();
        data.note_tags = (0..45).map(|i| format!("Etiqueta {i}")).collect();
        let (normalized, _) = normalize_data(serde_json::to_value(&data).unwrap());
        assert_eq!(normalized.note_tags, data.note_tags);
        let restored: AppData = serde_json::from_str(&serde_json::to_string(&normalized).unwrap()).unwrap();
        assert_eq!(restored.note_tags.len(), 45);
        assert!(restored.tasks.is_empty());
    }

    #[test]
    fn note_tag_catalog_migrates_existing_notes_and_deduplicates() {
        let mut raw = serde_json::to_value(AppData::default_data()).unwrap();
        raw[NOTE_TAGS_KEY] = json!(["  Trading  ", "trading", "Nueva", ""]);
        raw[TASKS_KEY] = json!([
            { "id": "a", "title": "A", "type": "note", "category_id": "general", "tags": ["TRADING", "IA"] },
            { "id": "b", "title": "B", "type": "task", "category_id": "general", "tags": ["Ignorar"] }
        ]);
        let (normalized, _) = normalize_data(raw.clone());
        assert_eq!(normalized.note_tags, vec!["Trading", "Nueva", "IA"]);
        assert_eq!(normalized.tasks[0].tags, vec!["TRADING", "IA"]);
        raw.as_object_mut().unwrap().remove(NOTE_TAGS_KEY);
        let (migrated, _) = normalize_data(raw);
        assert_eq!(migrated.note_tags, vec!["TRADING", "IA"]);
    }

    #[test]
    fn normalize_data_moves_invalid_parent_and_task_to_general() {
        let raw = json!({
            "__SCHEMA_VERSION__": 1,
            "__SYSTEM_HOME_TEXT__": "Enfoque",
            "__SYSTEM_CATEGORIES__": {
                "alpha": {
                    "id": "alpha",
                    "name": "Alpha",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "type": "niche",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [
                {
                    "title": "Task",
                    "comment": "",
                    "type": "task",
                    "done": false,
                    "category_id": "missing"
                }
            ],
            "__SYSTEM_FLOWS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        assert!(data.categories.contains_key(GENERAL_CATEGORY_ID));
        assert_eq!(
            data.categories.get("alpha").and_then(|category| category.parent_id.as_deref()),
            None
        );
        assert_eq!(data.tasks[0].category_id, GENERAL_CATEGORY_ID);
        assert!(!data.tasks[0].id.is_empty());
        assert!(data.tasks[0].images.is_empty());
        assert_eq!(data.home_text, "Enfoque");
        assert!(data.quick_texts.is_empty());
        assert!(data.flows.is_empty());
        assert!(data.global_flow_linked_note_ids.is_empty());
        assert_eq!(data.schema_version, SCHEMA_VERSION);
    }

    #[test]
    fn normalize_data_defaults_missing_or_invalid_home_text() {
        let missing_home_text = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (missing_data, missing_changed) = normalize_data(missing_home_text);

        assert!(missing_changed);
        assert_eq!(missing_data.home_text, DEFAULT_HOME_TEXT);

        let invalid_home_text = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_HOME_TEXT__": true,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (invalid_data, invalid_changed) = normalize_data(invalid_home_text);

        assert!(invalid_changed);
        assert_eq!(invalid_data.home_text, DEFAULT_HOME_TEXT);
    }

    #[test]
    fn normalize_data_preserves_blank_home_text() {
        let blank_home_text = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_HOME_TEXT__": "",
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_CONCEPT_NODES__": [],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(blank_home_text);

        assert!(!changed);
        assert_eq!(data.home_text, "");
    }

    #[test]
    fn app_data_serialization_preserves_home_text() {
        let mut data = AppData::default_data();
        data.home_text = "Mantente en movimiento.".to_string();

        let serialized = serde_json::to_value(&data).expect("app data should serialize");

        assert_eq!(
            serialized.get("__SYSTEM_HOME_TEXT__").and_then(|value| value.as_str()),
            Some("Mantente en movimiento.")
        );

        let deserialized: AppData =
            serde_json::from_value(serialized).expect("app data should deserialize");

        assert_eq!(deserialized.home_text, "Mantente en movimiento.");
    }

    #[test]
    fn normalize_data_preserves_images_and_defaults_missing_image_arrays() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [
                {
                    "id": "note_1",
                    "title": "",
                    "comment": "Primera línea\nSegunda línea",
                    "images": [
                        {
                            "id": "img_1",
                            "data_url": "data:image/png;base64,abc",
                            "name": "captura.png"
                        }
                    ],
                    "type": "note",
                    "done": false,
                    "category_id": "general"
                },
                {
                    "id": "task_1",
                    "title": "Tarea",
                    "comment": "",
                    "type": "task",
                    "done": false,
                    "category_id": "general"
                }
            ],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        assert_eq!(data.tasks[0].id, "note_1");
        assert_eq!(data.tasks[0].images.len(), 1);
        assert_eq!(data.tasks[0].images[0].name, "captura.png");
        assert!(data.tasks[1].images.is_empty());
        assert!(data.quick_texts.is_empty());
        assert!(data.flows.is_empty());
    }

    #[test]
    fn normalize_data_preserves_link_images() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [
                        {
                            "title": "Example",
                            "url": "https://example.com",
                            "map_note_id": "note-test",
                            "images": [
                                {
                                    "id": "img_test",
                                    "data_url": "data:image/png;base64,abc",
                                    "name": "test.png"
                                }
                            ]
                        }
                    ],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        let link = &data.categories["general"].links[0];
        assert_eq!(link.map_note_id.as_deref(), Some("note-test"));
        assert_eq!(link.images.len(), 1);
        assert_eq!(link.images[0].data_url, "data:image/png;base64,abc");
        assert_eq!(link.images[0].name, "test.png");
        assert_eq!(link.comments, "");
    }

    #[test]
    fn normalize_data_defaults_missing_link_images_to_empty() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [
                        {
                            "title": "Legacy",
                            "url": "https://example.com"
                        }
                    ],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": []
        });

        let (data, _changed) = normalize_data(raw);

        assert!(data.categories["general"].links[0].images.is_empty());
        assert_eq!(data.categories["general"].links[0].comments, "");
    }

    #[test]
    fn normalize_data_preserves_link_comments_and_defaults_missing_comments() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [
                        {
                            "title": "With comments",
                            "url": "https://example.com/a",
                            "images": [],
                            "comments": "Comentario guardado"
                        },
                        {
                            "title": "Without comments",
                            "url": "https://example.com/b",
                            "images": []
                        }
                    ],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        assert_eq!(data.categories["general"].links[0].comments, "Comentario guardado");
        assert_eq!(data.categories["general"].links[1].comments, "");
    }

    #[test]
    fn normalize_data_preserves_quick_texts() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_QUICK_TEXTS__": [
                {
                    "id": "qt_1",
                    "title": "Firma",
                    "content": "Hola,\nCarlos"
                }
            ],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        assert_eq!(data.quick_texts.len(), 1);
        assert_eq!(data.quick_texts[0].id, "qt_1");
        assert_eq!(data.quick_texts[0].title, "Firma");
        assert_eq!(data.quick_texts[0].content, "Hola,\nCarlos");
        assert!(data.quick_texts[0].group_ids.is_empty());
        assert_eq!(data.quick_texts[0].group_id, None);
        assert!(data.flows.is_empty());
    }

    #[test]
    fn normalize_data_migrates_legacy_quick_text_group_id_to_group_ids() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [
                {
                    "id": "group_a",
                    "name": "Grupo A",
                    "description": "",
                    "sort_order": 1,
                    "created_at": "2026-05-18T00:00:00.000Z",
                    "updated_at": "2026-05-18T00:00:00.000Z"
                }
            ],
            "__SYSTEM_QUICK_TEXTS__": [
                {
                    "id": "qt_legacy",
                    "title": "Firma",
                    "content": "Hola",
                    "group_id": "group_a",
                    "sort_order": 1
                }
            ],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        assert_eq!(data.quick_texts[0].group_ids, vec!["group_a".to_string()]);
        assert_eq!(data.quick_texts[0].group_id, Some("group_a".to_string()));
    }

    #[test]
    fn normalize_data_filters_and_dedupes_quick_text_group_ids() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [
                {
                    "id": "group_a",
                    "name": "Grupo A",
                    "description": "",
                    "sort_order": 1,
                    "created_at": "2026-05-18T00:00:00.000Z",
                    "updated_at": "2026-05-18T00:00:00.000Z"
                },
                {
                    "id": "group_b",
                    "name": "Grupo B",
                    "description": "",
                    "sort_order": 2,
                    "created_at": "2026-05-18T00:00:00.000Z",
                    "updated_at": "2026-05-18T00:00:00.000Z"
                }
            ],
            "__SYSTEM_QUICK_TEXTS__": [
                {
                    "id": "qt_multi",
                    "title": "Firma",
                    "content": "Hola",
                    "group_ids": ["group_a", "group_b", "group_a", "missing_group"],
                    "group_id": "group_b",
                    "sort_order": 1
                }
            ],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        assert_eq!(
            data.quick_texts[0].group_ids,
            vec!["group_a".to_string(), "group_b".to_string()]
        );
        assert_eq!(data.quick_texts[0].group_id, Some("group_a".to_string()));
    }

    #[test]
    fn normalize_data_preserves_flows() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [
                {
                    "id": "note_1",
                    "title": "Nota enlazada",
                    "comment": "",
                    "type": "note",
                    "done": false,
                    "category_id": "general"
                }
            ],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [
                {
                    "id": "flow_1",
                    "category_id": "general",
                    "title": "Flujo 1",
                    "comments": "Comentario del flujo",
                    "linked_note_ids": ["note_1", "missing_note", "note_1"],
                    "description": "",
                    "status": "draft",
                    "nodes": [
                        {
                            "id": "node_1",
                            "type": "process",
                            "title": "Paso 1",
                            "description": "",
                            "comments": "Comentario del nodo",
                            "linked_note_ids": ["note_1", "note_1", "missing_note"],
                            "position": { "x": 120, "y": 80 }
                        }
                    ],
                    "edges": [],
                    "created_at": "2026-05-03T00:00:00.000Z",
                    "updated_at": "2026-05-03T00:00:00.000Z"
                }
            ],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": ["note_1", "missing_note", "note_1"],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        assert_eq!(data.flows.len(), 1);
        assert_eq!(data.flows[0].id, "flow_1");
        assert_eq!(data.flows[0].category_id, Some("general".to_string()));
        assert_eq!(data.flows[0].comments, "Comentario del flujo");
        assert_eq!(data.flows[0].linked_note_ids, vec!["note_1".to_string()]);
        assert_eq!(data.flows[0].nodes.len(), 1);
        assert_eq!(data.flows[0].nodes[0].comments, "Comentario del nodo");
        assert_eq!(data.flows[0].nodes[0].linked_note_ids, vec!["note_1".to_string()]);
        assert_eq!(data.flows[0].nodes[0].position.x, 120);
        assert_eq!(data.flows[0].nodes[0].position.y, 80);
        assert_eq!(data.global_flow_linked_note_ids, vec!["note_1".to_string()]);
    }

    #[test]
    fn app_data_serialization_preserves_flow_comments_and_linked_notes() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_HOME_TEXT__": DEFAULT_HOME_TEXT,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [
                {
                    "id": "note_1",
                    "title": "Nota enlazada",
                    "comment": "",
                    "type": "note",
                    "done": false,
                    "category_id": "general"
                }
            ],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [
                {
                    "id": "flow_roundtrip",
                    "category_id": "general",
                    "title": "Flujo con contexto",
                    "comments": "Comentario persistente",
                    "linked_note_ids": ["note_1"],
                    "nodes": [
                        {
                            "id": "node_roundtrip",
                            "type": "process",
                            "title": "Paso",
                            "description": "",
                            "comments": "Comentario del nodo persistente",
                            "linked_note_ids": ["note_1"],
                            "position": { "x": 10, "y": 20 }
                        }
                    ],
                    "edges": [],
                    "created_at": "2026-01-01T00:00:00.000Z",
                    "updated_at": "2026-01-01T00:00:00.000Z"
                }
            ],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, _) = normalize_data(raw);
        let serialized = serde_json::to_value(&data).expect("app data should serialize");
        let flow = &serialized["__SYSTEM_FLOWS__"][0];
        let node = &flow["nodes"][0];

        assert_eq!(flow["comments"].as_str(), Some("Comentario persistente"));
        assert_eq!(flow["linked_note_ids"], json!(["note_1"]));
        assert_eq!(flow["category_id"].as_str(), Some("general"));
        assert_eq!(node["comments"].as_str(), Some("Comentario del nodo persistente"));
        assert_eq!(node["linked_note_ids"], json!(["note_1"]));
    }

    #[test]
    fn normalize_data_preserves_null_flow_category_id() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_HOME_TEXT__": DEFAULT_HOME_TEXT,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_CONCEPT_NODES__": [],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [
                {
                    "id": "flow_unlinked",
                    "category_id": null,
                    "title": "Flujo sin categoria",
                    "comments": "",
                    "linked_note_ids": [],
                    "nodes": [],
                    "edges": [],
                    "created_at": "2026-01-01T00:00:00.000Z",
                    "updated_at": "2026-01-01T00:00:00.000Z"
                }
            ],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, changed) = normalize_data(raw);

        assert!(!changed);
        assert_eq!(data.flows.len(), 1);
        assert_eq!(data.flows[0].category_id, None);
    }

    #[test]
    fn normalize_data_filters_global_quick_text_linked_note_ids() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_CATEGORIES__": {
                "general": {
                    "id": "general",
                    "name": "General",
                    "parent_id": null,
                    "icon": "Carpeta",
                    "links": [],
                    "notes": ""
                }
            },
            "__SYSTEM_TASKS__": [
                {
                    "id": "note_1",
                    "title": "Nota 1",
                    "comment": "",
                    "type": "note",
                    "done": false,
                    "category_id": "general"
                },
                {
                    "id": "task_1",
                    "title": "Tarea 1",
                    "comment": "",
                    "type": "task",
                    "done": false,
                    "category_id": "general"
                }
            ],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": ["note_1", "task_1", "missing_note", "note_1"]
        });

        let (data, changed) = normalize_data(raw);

        assert!(changed);
        assert_eq!(
            data.global_quick_text_linked_note_ids,
            vec!["note_1".to_string()]
        );
        assert_eq!(data.tasks.len(), 2);
        assert_eq!(data.tasks[0].id, "note_1");
        assert_eq!(data.tasks[1].id, "task_1");
    }

    #[test]
    fn migrate_legacy_data_creates_categories_and_maps_tasks() {
        let raw = json!({
            "General": {
                "icon": "Trabajo",
                "type": "niche",
                "links": [],
                "notes": "nota general"
            },
            "Ideas": {
                "icon": "Ideas",
                "type": "notebook",
                "links": [],
                "notes": ""
            },
            "__SYSTEM_TASKS__": [
                {
                    "title": "Pendiente",
                    "comment": "",
                    "type": "task",
                    "done": false,
                    "category": "Ideas"
                },
                {
                    "title": "Sin categoria",
                    "comment": "",
                    "type": "note",
                    "done": false,
                    "category": "Nueva"
                }
            ]
        });

        let data = migrate_legacy_data(raw);

        assert_eq!(data.schema_version, SCHEMA_VERSION);
        assert_eq!(data.categories.get(GENERAL_CATEGORY_ID).map(|category| category.icon.as_str()), Some("Trabajo"));
        assert!(data.categories.values().any(|category| category.name == "Ideas"));
        assert!(data.categories.values().any(|category| category.name == "Nueva"));
        assert_eq!(data.tasks.len(), 2);
        assert_ne!(data.tasks[0].category_id, GENERAL_CATEGORY_ID);
        assert_ne!(data.tasks[1].category_id, GENERAL_CATEGORY_ID);
    }

    #[test]
    fn concept_map_round_trip_preserves_note_references_without_duplicates() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_HOME_TEXT__": DEFAULT_HOME_TEXT,
            "__SYSTEM_CATEGORIES__": {
                "general": { "id": "general", "name": "General", "parent_id": null, "icon": "Carpeta", "links": [], "notes": "" },
                "research": { "id": "research", "name": "Investigacion", "parent_id": "general", "icon": "Ideas", "links": [], "notes": "" }
            },
            "__SYSTEM_TASKS__": [
                { "id": "note_a", "title": "Apunte", "comment": "Texto", "type": "note", "done": false, "category_id": "general", "tags": [], "images": [],
                  "links": [{"id":"l1", "title":"Documentación", "url":"https://example.com/source"}],
                  "documents": [{"id":"d1", "name":"datos.pdf", "mime_type":"application/pdf", "data_url":"data:application/pdf;base64,SGVsbG8="}]
                },
                { "id": "task_b", "title": "Pendiente", "comment": "", "type": "task", "done": false, "category_id": "general", "tags": [], "images": [] }
            ],
            "__SYSTEM_CONCEPT_NODES__": [
                { "id": "c1", "category_id": "research", "parent_id": null, "title": "Concepto", "color": "teal", "icon": "Layers", "linked_note_ids": ["note_a", "note_a", "task_b", "missing"], "group_note_ids": ["note_a", "note_a", "missing"], "is_group": true, "group_member_keys": ["c2"], "group_title": "Mercados" },
                { "id": "c2", "category_id": "research", "parent_id": "c1", "parent_note_id": "note_a", "title": "Subconcepto", "color": "amber", "icon": "Layers", "linked_note_ids": ["note_a"], "position": { "x": -325, "y": 1480 }, "width": 415,
                  "note_positions": {"note_a": {"x": 950, "y": 1250}, "missing": {"x": 250, "y": 300}}
                }
            ],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });

        let (data, _) = normalize_data(raw);
        assert_eq!(data.concept_nodes.len(), 2);
        assert_eq!(data.concept_nodes[0].linked_note_ids, vec!["note_a".to_string()]);
        assert_eq!(data.concept_nodes[0].group_note_ids, vec!["note_a".to_string()]);
        assert!(data.concept_nodes[0].is_group);
        assert_eq!(data.concept_nodes[0].group_member_keys, Some(vec!["c2".to_string()]));
        assert_eq!(data.concept_nodes[0].group_title.as_deref(), Some("Mercados"));
        assert_eq!(data.concept_nodes[1].linked_note_ids, vec!["note_a".to_string()]);
        assert!(data.concept_nodes[1].group_note_ids.is_empty());
        assert_eq!(data.concept_nodes[1].parent_note_id.as_deref(), Some("note_a"));
        assert_eq!(data.concept_nodes[1].parent_id.as_deref(), Some("c1"));
        assert_eq!(data.concept_nodes[1].position.as_ref().map(|pos| (pos.x, pos.y)), Some((-325, 1480)));
        assert_eq!(data.concept_nodes[1].width, Some(415));
        assert_eq!(data.concept_nodes[1].note_positions.len(), 1);
        assert_eq!(data.concept_nodes[1].note_positions["note_a"].x, 950);
        assert_eq!(data.concept_nodes[1].note_positions["note_a"].y, 1250);
        assert_eq!(data.tasks[0].links.len(), 1);
        assert_eq!(data.tasks[0].links[0].url, "https://example.com/source");
        assert_eq!(data.tasks[0].documents.len(), 1);
        assert_eq!(data.tasks[0].documents[0].name, "datos.pdf");
        assert_eq!(data.concept_nodes[0].width, None);
        assert_eq!(data.tasks.len(), 2);
        assert_eq!(data.tasks[0].category_id, "general");

        let stored = serde_json::to_value(&data).expect("serialize updated concept schema");
        assert!(stored.get("__SYSTEM_CONCEPT_NODES__").is_some());
        let (restored, _) = normalize_data(stored);
        assert_eq!(restored.concept_nodes, data.concept_nodes);
        assert_eq!(restored.tasks.len(), data.tasks.len());
        assert_eq!(restored.tasks[0], data.tasks[0]);
    }

    #[test]
    fn concept_map_archives_survive_save_and_load() {
        let mut raw = serde_json::to_value(AppData::default_data()).unwrap();
        raw["__SYSTEM_CATEGORIES__"]["general"]["map_archive_offsets"] = json!({
            "__category_root__": { "x": -320, "y": 185 },
            "parent": { "x": 420, "y": -220 },
            "parent::linked": { "x": -80, "y": -185 }
        });
        raw["__SYSTEM_TASKS__"] = json!([
            { "id": "linked", "title": "Archived note", "type": "note", "category_id": "general" }
        ]);
        raw["__SYSTEM_CONCEPT_NODES__"] = json!([
            { "id": "parent", "category_id": "general", "title": "Parent", "archived": true,
              "linked_note_ids": ["linked"], "archived_note_ids": ["linked", "linked", "missing"],
              "note_positions": { "linked": { "x": -250, "y": 420 } } },
            { "id": "legacy", "category_id": "general", "title": "Legacy" }
        ]);
        let (data, _) = normalize_data(raw);
        assert!(data.concept_nodes[0].archived);
        assert_eq!(data.concept_nodes[0].archived_note_ids, vec!["linked".to_string()]);
        assert!(!data.concept_nodes[1].archived);
        assert!(data.concept_nodes[1].archived_note_ids.is_empty());
        let stored = serde_json::to_value(&data).unwrap();
        let (restored, _) = normalize_data(stored);
        assert_eq!(restored.concept_nodes, data.concept_nodes);
        assert_eq!(restored.tasks, data.tasks);
        assert_eq!(restored.categories, data.categories);
        assert_eq!(restored.categories["general"].map_archive_offsets["parent"], FlowPosition { x: 420, y: -220 });
        assert_eq!(restored.categories["general"].map_archive_offsets.len(), 3);
    }

    #[test]
    fn concept_map_root_position_survives_save_and_load() {
        let mut data = AppData::default_data();
        data.categories.get_mut(GENERAL_CATEGORY_ID).unwrap().map_root_position =
            Some(FlowPosition { x: 180, y: -360 });

        let stored = serde_json::to_value(&data).expect("serialize category root position");
        let (restored, _) = normalize_data(stored);
        assert_eq!(
            restored.categories[GENERAL_CATEGORY_ID].map_root_position,
            Some(FlowPosition { x: 180, y: -360 }),
        );
    }

    #[test]
    fn concept_map_breaks_cycles_and_ignores_missing_categories() {
        let raw = json!({
            "__SCHEMA_VERSION__": SCHEMA_VERSION,
            "__SYSTEM_HOME_TEXT__": DEFAULT_HOME_TEXT,
            "__SYSTEM_CATEGORIES__": {
                "general": { "id": "general", "name": "General", "parent_id": null, "icon": "Carpeta", "links": [], "notes": "" }
            },
            "__SYSTEM_TASKS__": [],
            "__SYSTEM_CONCEPT_NODES__": [
                { "id": "a", "category_id": "general", "parent_id": "b", "title": "A", "color": "emerald", "icon": "Layers", "linked_note_ids": [] },
                { "id": "b", "category_id": "general", "parent_id": "a", "title": "B", "color": "emerald", "icon": "Layers", "linked_note_ids": [] },
                { "id": "lost", "category_id": "not-a-category", "parent_id": null, "title": "Lost", "color": "emerald", "icon": "Layers", "linked_note_ids": [] }
            ],
            "__SYSTEM_QUICK_TEXTS__": [],
            "__SYSTEM_QUICK_TEXT_GROUPS__": [],
            "__SYSTEM_FLOWS__": [],
            "__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__": [],
            "__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__": []
        });
        let (data, changed) = normalize_data(raw);
        assert!(changed);
        assert_eq!(data.concept_nodes.len(), 2);
        assert!(data.concept_nodes.iter().any(|node| node.parent_id.is_none()));
        let mut by_id = HashMap::new();
        for node in &data.concept_nodes { by_id.insert(node.id.clone(), node.parent_id.clone()); }
        for node in &data.concept_nodes {
            let mut seen = HashSet::from([node.id.clone()]);
            let mut cursor = node.parent_id.clone();
            while let Some(id) = cursor {
                assert!(seen.insert(id.clone()), "cycle should have been normalized");
                cursor = by_id.get(&id).cloned().flatten();
            }
        }
    }

    #[test]
    fn note_tasks_survive_save_and_reload() {
        let mut changed = false;
        let note = item_from_value(json!({
            "id": "note-1", "title": "Investigación", "type": "note", "category_id": "general",
            "note_tasks": [
                { "id": "first", "title": " Leer el informe ", "done": true },
                { "id": "second", "title": "Revisar anexos" },
                { "id": "second", "title": "Duplicada" },
                { "id": "empty", "title": "  " }
            ]
        }), &mut changed);
        assert!(changed);
        assert_eq!(note.note_tasks.len(), 2);
        assert_eq!(note.note_tasks[0].title, "Leer el informe");
        assert!(note.note_tasks[0].done);
        assert!(!note.note_tasks[1].done);

        let saved = serde_json::to_value(&note).unwrap();
        let decoded: Item = serde_json::from_value(saved.clone()).unwrap();
        let mut changed = false;
        assert_eq!(decoded, note);
        assert_eq!(item_from_value(saved, &mut changed), note);
        assert!(!changed);
    }

    #[test]
    fn migrate_legacy_data_defaults_link_images_to_empty() {
        let raw = json!({
            "General": {
                "icon": "Trabajo",
                "links": [
                    {
                        "title": "Legacy",
                        "url": "https://example.com"
                    }
                ],
                "notes": ""
            }
        });

        let data = migrate_legacy_data(raw);

        assert_eq!(data.categories[GENERAL_CATEGORY_ID].links.len(), 1);
        assert!(data.categories[GENERAL_CATEGORY_ID].links[0].images.is_empty());
    }
}
