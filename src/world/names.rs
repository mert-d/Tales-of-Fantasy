// world/names.rs

use crate::core::constants::*;

const HUMAN_PREFIXES: &[&str] = &["West", "East", "North", "South", "King", "Queen", "Iron", "Gold", "High", "Low", "Val", "Ald", "Gale"];
const HUMAN_SUFFIXES: &[&str] = &["march", "port", "more", "land", "shire", "helm", "guard", "keep", "stead", "ton", "field", "wood"];

const ELF_PREFIXES: &[&str] = &["Tha", "Lo", "Syl", "Ael", "Fae", "Gala", "Ith", "Ly", "Nim", "Cale"];
const ELF_MIDDLES: &[&str] = &["las", "ran", "va", "ri", "en", "riel", "win", "thian", "lorn", "sil"];
const ELF_SUFFIXES: &[&str] = &["siel", "dor", "ris", "ia", "aeth", "dion", "mar", "lon", "ien"];

const DWARF_PREFIXES: &[&str] = &["Iron", "Deep", "Stone", "Grim", "Thunder", "Dark", "Frost", "Fire", "Gold", "Silver", "Brass"];
const DWARF_SUFFIXES: &[&str] = &["hold", "forge", "crag", "peak", "hammer", "beard", "fall", "mountain", "gate", "mine"];

const ORC_PREFIXES: &[&str] = &["Gruk", "Blood", "Skull", "Bone", "Gore", "Black", "Grim", "Morg", "Krag", "Uruk", "Zog"];
const ORC_SUFFIXES: &[&str] = &["mar", "fang", "crag", "mash", "thak", "bash", "gash", "dush", "snaga", "gul"];

const UNDEAD_PREFIXES: &[&str] = &["Necro", "Dusk", "Grim", "Karn", "Bane", "Shadow", "Night", "Grave", "Crypt", "Death", "Soul"];
const UNDEAD_SUFFIXES: &[&str] = &["th", "hollow", "veil", "fall", "keep", "pire", "watch", "shade", "light", "tide"];

// Deterministic random number generator based on seed
fn pseudo_random(seed: u64) -> u64 {
    let mut x = seed;
    x ^= x << 13;
    x ^= x >> 7;
    x ^= x << 17;
    x
}

pub fn generate_name(race_id: u8, seed: u64) -> String {
    let rnd1 = pseudo_random(seed);
    let rnd2 = pseudo_random(rnd1);
    let rnd3 = pseudo_random(rnd2);

    match race_id {
        RACE_HUMAN => {
            let p = HUMAN_PREFIXES[(rnd1 as usize) % HUMAN_PREFIXES.len()];
            let s = HUMAN_SUFFIXES[(rnd2 as usize) % HUMAN_SUFFIXES.len()];
            format!("{}{}", p, s)
        }
        RACE_ELF => {
            let p = ELF_PREFIXES[(rnd1 as usize) % ELF_PREFIXES.len()];
            if rnd2 % 2 == 0 {
                let m = ELF_MIDDLES[(rnd2 as usize) % ELF_MIDDLES.len()];
                let s = ELF_SUFFIXES[(rnd3 as usize) % ELF_SUFFIXES.len()];
                format!("{}{}{}", p, m, s)
            } else {
                let s = ELF_SUFFIXES[(rnd3 as usize) % ELF_SUFFIXES.len()];
                format!("{}{}", p, s)
            }
        }
        RACE_DWARF => {
            let p = DWARF_PREFIXES[(rnd1 as usize) % DWARF_PREFIXES.len()];
            let s = DWARF_SUFFIXES[(rnd2 as usize) % DWARF_SUFFIXES.len()];
            format!("{}{}", p, s)
        }
        RACE_ORC => {
            let p = ORC_PREFIXES[(rnd1 as usize) % ORC_PREFIXES.len()];
            let s = ORC_SUFFIXES[(rnd2 as usize) % ORC_SUFFIXES.len()];
            format!("{}{}", p, s)
        }
        RACE_UNDEAD => {
            let p = UNDEAD_PREFIXES[(rnd1 as usize) % UNDEAD_PREFIXES.len()];
            let s = UNDEAD_SUFFIXES[(rnd2 as usize) % UNDEAD_SUFFIXES.len()];
            format!("{}{}", p, s)
        }
        _ => {
            // Fallback for unknown races
            format!("Nation-{}", seed)
        }
    }
}
