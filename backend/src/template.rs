use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Template {
    pub id: String,
    pub revision: String,
    pub title: String,
    pub subtitle: String,
    pub footer: String,
    pub danger_notice: String,
    pub sections: Vec<TemplateSection>,
    pub safety_rules: Vec<String>,
    pub safety_stop: String,
    pub approval_note: String,
    pub escalation_number: String,
    pub escalation_title: String,
    pub escalation_guidance: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TemplateSection {
    pub id: String,
    pub group: String,
    pub number: String,
    pub title: String,
    pub kind: SectionKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(default)]
    pub fields: Vec<MetaField>,
    #[serde(default)]
    pub items: Vec<TemplateItem>,
    #[serde(default)]
    pub tables: Vec<MetaTable>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reference: Option<ReferenceTable>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SectionKind {
    Checklist,
    DailyReadings,
    CorrectiveActions,
    Reference,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MetaField {
    pub id: String,
    pub label: String,
    pub kind: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub required: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub placeholder: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TemplateItem {
    pub id: String,
    pub text: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MetaTable {
    pub id: String,
    pub columns: Vec<String>,
    pub rows: Vec<MetaTableRow>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MetaTableRow {
    pub id: String,
    pub label: String,
    pub cells: Vec<MetaField>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceTable {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
    #[serde(default)]
    pub note: Option<String>,
}

impl Template {
    pub fn checklist_items(&self) -> Vec<&TemplateItem> {
        self.sections
            .iter()
            .filter(|s| s.kind == SectionKind::Checklist)
            .flat_map(|s| s.items.iter())
            .collect()
    }

    pub fn daily_items(&self) -> Vec<&TemplateItem> {
        self.sections
            .iter()
            .filter(|s| s.kind == SectionKind::DailyReadings)
            .flat_map(|s| s.items.iter())
            .collect()
    }

    pub fn required_meta_fields(&self) -> Vec<&MetaField> {
        let mut fields: Vec<&MetaField> = Vec::new();
        for section in &self.sections {
            if section.kind != SectionKind::Checklist {
                continue;
            }
            for field in &section.fields {
                if field.required {
                    fields.push(field);
                }
            }
            for table in &section.tables {
                for row in &table.rows {
                    for cell in &row.cells {
                        if cell.required {
                            fields.push(cell);
                        }
                    }
                }
            }
        }
        fields
    }
}
