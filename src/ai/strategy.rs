// ai/strategy.rs
use crate::core::ecs::{NationStore};
use crate::core::constants::*;

pub fn evaluate_strategies(nations: &mut NationStore) {
    for n in 0..nations.active.len() {
        if !nations.active[n] { continue; }
        
        let mut scores = [0.0; 5]; // EXPAND, FORTIFY, RESEARCH, CONQUER, SURVIVE
        
        let pop = nations.total_population[n];
        let cells = nations.total_cells[n] as f64;
        let gold = nations.gold[n];
        let stability = nations.avg_stability[n]; // Currently not fully calculated in stability.rs, but we can use it
        
        // EXPAND: Good when population is high but cells are low
        if pop > 0.0 {
            scores[AI_EXPAND as usize] = 50.0 + (pop / (cells + 1.0)) * 0.1;
        }

        // FORTIFY: Good when gold is high and stability is low, or just a baseline
        scores[AI_FORTIFY as usize] = 20.0 + (gold * 0.01) + ((1.0 - stability as f64) * 50.0);
        
        // RESEARCH: Good when we have a steady economy
        scores[AI_RESEARCH as usize] = 30.0 + (nations.science_per_tick[n] as f64 * 2.0);
        
        // TRADE BOOSTS:
        let trade_inc = nations.trade_income[n];
        let partners = nations.trade_partner_count[n] as f64;
        
        // If high trade income, prefer FORTIFY to protect wealth
        scores[AI_FORTIFY as usize] += trade_inc * 0.5;
        
        // If no trade partners, prefer EXPAND to find neighbors
        if partners == 0.0 && cells < 20.0 {
            scores[AI_EXPAND as usize] += 20.0;
        }
        
        // CONQUER: Good when we have high garrison/population
        let mut conquer_bonus = 0.0;
        let mut ally_count = 0;
        let mut war_count = 0;
        for i in 0..nations.active.len() {
            if i != n && nations.active[i] {
                let rel = nations.relations[n * MAX_NATIONS + i];
                if rel == DIPLO_WAR { war_count += 1; }
                if rel == DIPLO_ALLY { ally_count += 1; }
                
                // Opportunistic: enemy is at war with someone else
                if rel == DIPLO_WAR {
                    for j in 0..nations.active.len() {
                        if j != n && j != i && nations.active[j] && nations.relations[i * MAX_NATIONS + j] == DIPLO_WAR {
                            conquer_bonus += 5.0; // Enemy is distracted
                        }
                    }
                }
            }
        }
        
        scores[AI_CONQUER as usize] = 10.0 + (nations.total_garrison[n] * 0.05) + conquer_bonus;

        // FORTIFY boost from allies
        scores[AI_FORTIFY as usize] += ally_count as f64 * 10.0;

        // SURVIVE: panic mode if outnumbered
        if war_count >= 2 {
            scores[AI_SURVIVE as usize] += 30.0;
        }

        // Apply traits
        let race = nations.race_id[n];
        match race {
            RACE_ORC => { scores[AI_CONQUER as usize] *= 1.5; scores[AI_EXPAND as usize] *= 1.2; },
            RACE_ELF => { scores[AI_RESEARCH as usize] *= 1.5; scores[AI_FORTIFY as usize] *= 1.2; },
            RACE_DWARF => { scores[AI_FORTIFY as usize] *= 1.5; },
            RACE_HUMAN => { scores[AI_EXPAND as usize] *= 1.3; },
            RACE_UNDEAD => { scores[AI_CONQUER as usize] *= 1.3; },
            _ => {}
        }

        // Pick highest score
        let mut best_strategy = AI_EXPAND;
        let mut best_score = scores[AI_EXPAND as usize];
        
        for (i, &score) in scores.iter().enumerate() {
            if score > best_score {
                best_score = score;
                best_strategy = i as u8;
            }
        }
        
        nations.ai_strategy[n] = best_strategy;
    }
}

