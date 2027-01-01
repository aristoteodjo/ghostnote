use crate::store::{self, title_of};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::Path,
};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

const MAX_RESULTS: usize = 40;
const MAX_SNIPPETS: usize = 3;
const DAY_MS: f64 = 86_400_000.0;

struct Indexed {
    title: String,
    content: String,
    folded_title: String,
    folded: String,
    words: HashSet<String>,
    modified: u64,
    size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Meta {
    pub id: String,
    pub title: String,
    pub modified: u64,
    pub excerpt: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snippet {
    pub text: String,
    /// UTF-16 ranges inside `text`, as the webview counts.
    pub marks: Vec<(u32, u32)>,
    /// UTF-16 position of the first match in the document.
    pub from: u32,
    pub to: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    pub id: String,
    pub title: String,
    pub title_marks: Vec<(u32, u32)>,
    pub modified: u64,
    pub score: f64,
    pub snippets: Vec<Snippet>,
}

fn fold_char(c: char) -> impl Iterator<Item = char> {
    std::iter::once(c)
        .nfd()
        .filter(|c| !is_combining_mark(*c))
        .flat_map(char::to_lowercase)
}

fn fold(text: &str) -> String {
    text.chars().flat_map(fold_char).collect()
}

/// Maps every folded byte to the source UTF-16 range it came from.
fn fold_map(text: &str) -> Vec<(u32, u32)> {
    let mut map = Vec::with_capacity(text.len());
    let mut at = 0u32;
    for c in text.chars() {
        let end = at + c.len_utf16() as u32;
        for f in fold_char(c) {
            map.extend(std::iter::repeat_n((at, end), f.len_utf8()));
        }
        at = end;
    }
    map
}

fn words(folded: &str) -> HashSet<String> {
    folded
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.chars().count() >= 4)
        .map(str::to_owned)
        .collect()
}

/// Edit distance where swapping two neighbors, the usual typo, costs one.
fn within_edits(a: &str, b: &str, max: usize) -> bool {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    if a.len().abs_diff(b.len()) > max {
        return false;
    }
    let mut before: Vec<usize> = Vec::new();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut next = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            let same = usize::from(a[i - 1] != b[j - 1]);
            next[j] = (row[j - 1] + same).min(row[j] + 1).min(next[j - 1] + 1);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                next[j] = next[j].min(before[j - 2] + 1);
            }
        }
        before = std::mem::replace(&mut row, next);
    }
    row[b.len()] <= max
}

fn merge(mut ranges: Vec<(u32, u32)>) -> Vec<(u32, u32)> {
    ranges.sort_unstable();
    let mut out: Vec<(u32, u32)> = Vec::new();
    for (from, to) in ranges {
        match out.last_mut() {
            Some(last) if from <= last.1 => last.1 = last.1.max(to),
            _ => out.push((from, to)),
        }
    }
    out
}

fn marks_in(text: &str, tokens: &[String]) -> Vec<(u32, u32)> {
    let (folded, map) = (fold(text), fold_map(text));
    merge(
        tokens
            .iter()
            .flat_map(|t| folded.match_indices(t.as_str()))
            .map(|(i, t)| (map[i].0, map[i + t.len() - 1].1))
            .collect(),
    )
}

fn excerpt(content: &str) -> String {
    let line = content
        .lines()
        .map(|l| l.trim_matches(|c: char| c.is_whitespace() || "#>-*`|".contains(c)))
        .filter(|l| !l.is_empty())
        .take(2)
        .collect::<Vec<_>>()
        .join(" · ");
    line.chars().take(140).collect()
}

fn utf16_slice(text: &str, from: u32, to: u32) -> String {
    let mut at = 0;
    text.chars()
        .filter(|c| {
            let start = at;
            at += c.len_utf16() as u32;
            start >= from && start < to
        })
        .collect()
}

fn snippets(doc: &Indexed, tokens: &[String]) -> Vec<Snippet> {
    let mut hits: Vec<(usize, usize)> = tokens
        .iter()
        .flat_map(|t| doc.folded.match_indices(t.as_str()).take(200))
        .map(|(i, t)| (i, i + t.len()))
        .collect();
    if hits.is_empty() {
        return Vec::new();
    }
    hits.sort_unstable();
    let map = fold_map(&doc.content);
    let mut out: Vec<Snippet> = Vec::new();
    let mut covered = 0u32;
    for (start, end) in hits {
        let (from, to) = (map[start].0, map[end - 1].1);
        if from < covered {
            continue;
        }
        let lead = utf16_slice(&doc.content, from.saturating_sub(40), from);
        // Start on a whole word unless the window reaches the document start.
        let lead = match lead.find(char::is_whitespace) {
            Some(cut) if from > 40 => format!("…{}", lead[cut..].trim_start()),
            _ => lead,
        };
        let window = lead + &utf16_slice(&doc.content, from, to + 90);
        let text = window.split_whitespace().collect::<Vec<_>>().join(" ");
        covered = to + 90;
        out.push(Snippet {
            marks: marks_in(&text, tokens),
            text,
            from,
            to,
        });
        if out.len() == MAX_SNIPPETS {
            break;
        }
    }
    out
}

fn title_score(title: &str, query: &str, tokens: &[String]) -> f64 {
    if title == query {
        return 120.0;
    }
    if title.starts_with(query) {
        return 90.0;
    }
    let found = tokens.iter().filter(|t| title.contains(t.as_str())).count();
    let boundary = title
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| tokens.iter().any(|t| w.starts_with(t.as_str())))
        .count();
    45.0 * found as f64 / tokens.len() as f64 + 10.0 * boundary.min(3) as f64
}

#[derive(Default)]
pub struct Index {
    docs: HashMap<String, Indexed>,
}

impl Index {
    /// Only files whose mtime or size changed are read again.
    pub fn refresh(&mut self, root: &Path) {
        let mut seen = HashSet::new();
        for path in store::walk(root) {
            let (Some(id), Ok(meta)) = (store::id_of(root, &path), fs::metadata(&path)) else {
                continue;
            };
            let (modified, size) = (store::mtime_ms(&meta), meta.len());
            let fresh = self
                .docs
                .get(&id)
                .is_some_and(|d| d.modified == modified && d.size == size);
            if !fresh {
                let Ok(content) = fs::read_to_string(&path) else {
                    continue;
                };
                self.insert(&id, &content, modified, size);
            }
            seen.insert(id);
        }
        self.docs.retain(|id, _| seen.contains(id));
    }

    pub fn insert(&mut self, id: &str, content: &str, modified: u64, size: u64) {
        // The editor counts a CRLF as one position.
        let content = content.replace("\r\n", "\n");
        let title = title_of(id);
        let folded = fold(&content);
        self.docs.insert(
            id.into(),
            Indexed {
                folded_title: fold(&title),
                words: words(&folded),
                title,
                folded,
                content,
                modified,
                size,
            },
        );
    }

    pub fn list(&self, opened: &HashMap<String, u64>) -> Vec<Meta> {
        let mut all: Vec<Meta> = self
            .docs
            .iter()
            .map(|(id, d)| Meta {
                id: id.clone(),
                title: d.title.clone(),
                modified: d.modified,
                excerpt: excerpt(&d.content),
            })
            .collect();
        let recency = |m: &Meta| m.modified.max(opened.get(&m.id).copied().unwrap_or(0));
        all.sort_by(|a, b| recency(b).cmp(&recency(a)).then_with(|| a.id.cmp(&b.id)));
        all
    }

    pub fn search(&self, query: &str, opened: &HashMap<String, u64>, now: u64) -> Vec<Hit> {
        let query = fold(query.trim());
        let tokens: Vec<String> = query.split_whitespace().map(str::to_owned).collect();
        if tokens.is_empty() {
            return Vec::new();
        }
        let mut ranked: Vec<(f64, &String, &Indexed, Vec<String>)> = Vec::new();
        for (id, doc) in &self.docs {
            let Some((penalty, effective)) = Self::resolve_tokens(doc, &tokens) else {
                continue;
            };
            let occurrences: usize = effective
                .iter()
                .map(|t| doc.folded.matches(t.as_str()).take(50).count())
                .sum();
            let phrase = tokens.len() > 1 && doc.folded.contains(&query);
            let recent = doc.modified.max(opened.get(id).copied().unwrap_or(0));
            let age = now.saturating_sub(recent) as f64 / DAY_MS;
            let score = (title_score(&doc.folded_title, &query, &effective)
                + 8.0 * (1.0 + occurrences as f64).ln()
                + if phrase { 25.0 } else { 0.0 }
                + 12.0 / (1.0 + age / 7.0))
                * penalty;
            ranked.push((score, id, doc, effective));
        }
        ranked.sort_by(|a, b| b.0.total_cmp(&a.0).then_with(|| a.1.cmp(b.1)));
        ranked
            .into_iter()
            .take(MAX_RESULTS)
            .map(|(score, id, doc, tokens)| Hit {
                id: id.clone(),
                title: doc.title.clone(),
                title_marks: marks_in(&doc.title, &tokens),
                modified: doc.modified,
                score,
                snippets: snippets(doc, &tokens),
            })
            .collect()
    }

    /// Every token must be found. A missing one may be replaced by a close
    /// word of the document (typo), at a ranking cost.
    fn resolve_tokens(doc: &Indexed, tokens: &[String]) -> Option<(f64, Vec<String>)> {
        let mut penalty = 1.0;
        let mut effective = Vec::with_capacity(tokens.len());
        for token in tokens {
            if doc.folded_title.contains(token.as_str()) || doc.folded.contains(token.as_str()) {
                effective.push(token.clone());
                continue;
            }
            let max = match token.chars().count() {
                0..=3 => return None,
                4..=7 => 1,
                _ => 2,
            };
            let title_words = words(&doc.folded_title);
            let close = title_words
                .iter()
                .chain(&doc.words)
                .filter(|w| within_edits(token, w, max))
                .min()?;
            penalty *= 0.4;
            effective.push(close.clone());
        }
        Some((penalty, effective))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn index(docs: &[(&str, &str)]) -> Index {
        let mut index = Index::default();
        for (id, content) in docs {
            index.insert(id, content, 1000, content.len() as u64);
        }
        index
    }

    fn ids(index: &Index, q: &str) -> Vec<String> {
        index
            .search(q, &HashMap::new(), 1000)
            .into_iter()
            .map(|h| h.id)
            .collect()
    }

    #[test]
    fn positions_are_utf16_and_ignore_accents() {
        let content = "👻 Été à la plage";
        let index = index(&[("a.md", content)]);
        let hit = &index.search("ete", &HashMap::new(), 1000)[0].snippets[0];
        let utf16: Vec<u16> = content.encode_utf16().collect();
        let found = String::from_utf16(&utf16[hit.from as usize..hit.to as usize]).unwrap();
        assert_eq!(found, "Été");
        assert_eq!(hit.marks, vec![(3, 6)]);
    }

    #[test]
    fn snippets_start_on_a_whole_word() {
        let content = format!("{} cible fin", "motlong".repeat(3) + &" autre".repeat(12));
        let index = index(&[("a.md", &content)]);
        let hit = &index.search("cible", &HashMap::new(), 1000)[0].snippets[0];
        assert!(hit.text.starts_with("…autre "), "{}", hit.text);
    }

    #[test]
    fn crlf_positions_match_the_editor() {
        let index = index(&[("a.md", "x\r\ny\r\ncible")]);
        assert_eq!(
            index.search("cible", &HashMap::new(), 1000)[0].snippets[0].from,
            4
        );
    }

    #[test]
    fn title_outranks_content_and_all_tokens_are_required() {
        let index = index(&[
            ("Budget.md", "rien"),
            ("Autre.md", "le budget budget budget annuel"),
        ]);
        assert_eq!(ids(&index, "budget"), ["Budget.md", "Autre.md"]);
        assert_eq!(ids(&index, "budget annuel"), ["Autre.md"]);
    }

    #[test]
    fn typos_match_below_exact_results() {
        let index = index(&[
            ("a.md", "une reunion demain"),
            ("b.md", "une reunoin demain"),
        ]);
        assert_eq!(ids(&index, "reunion"), ["a.md", "b.md"]);
        assert!(ids(&index, "zzz").is_empty());
    }

    #[test]
    fn recent_documents_win_ties() {
        let index = index(&[("a.md", "mot"), ("b.md", "mot")]);
        let opened = HashMap::from([("b.md".to_string(), 90 * 86_400_000)]);
        let hits = index.search("mot", &opened, 90 * 86_400_000);
        assert_eq!(hits[0].id, "b.md");
    }

    #[test]
    fn stays_fast_on_a_large_collection() {
        let body = "Lorem ipsum dolor sit amet consectetur adipiscing elit. ".repeat(60);
        let mut index = Index::default();
        for i in 0..2000 {
            index.insert(&format!("{i}.md"), &format!("{body} note{i}"), 1000, 1);
        }
        let start = std::time::Instant::now();
        assert!(!ids(&index, "ipsum dolor").is_empty());
        assert!(start.elapsed().as_millis() < 2000);
    }
}
