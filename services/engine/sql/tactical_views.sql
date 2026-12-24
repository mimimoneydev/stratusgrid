-- StratusGrid tactical analytics views (DuckDB dialect, DataGrip compatible)
-- Base tables are registered in-memory by app.analytics.TelemetryWarehouse.
-- Column `round_no` is the 1-based round number.

CREATE OR REPLACE VIEW v_round_economy AS
SELECT
    round_no,
    c9_side,
    buy_tier_c9,
    buy_tier_opp,
    buy_diff_c9,
    loadout_c9,
    loadout_opp,
    c9_won,
    site,
    planted,
    plant_time,
    round_end_time,
    end_reason,
    round_type,
    round_size,
    CASE WHEN c9_side = 'attack' THEN c9_won ELSE NOT c9_won END AS attack_won,
    ROUND(win_prob_pre * 100, 1) AS win_prob_pre_pct,
    ROUND(win_prob_post * 100, 1) AS win_prob_post_pct
FROM rounds;

CREATE OR REPLACE VIEW v_buy_tier_performance AS
SELECT
    buy_tier_c9,
    c9_side,
    COUNT(*) AS rounds_played,
    SUM(CASE WHEN c9_won THEN 1 ELSE 0 END) AS wins,
    ROUND(AVG(CASE WHEN c9_won THEN 1.0 ELSE 0.0 END) * 100, 1) AS win_rate_pct,
    ROUND(AVG(buy_diff_c9), 0) AS avg_buy_diff
FROM rounds
GROUP BY buy_tier_c9, c9_side;

CREATE OR REPLACE VIEW v_first_duels AS
SELECT
    id AS kill_id,
    round_no,
    t,
    killer_id,
    killer_name,
    killer_team_id,
    killer_role,
    killer_agent,
    victim_id,
    victim_name,
    victim_team_id,
    victim_role,
    victim_agent,
    weapon,
    weapon_category,
    distance,
    headshot,
    traded,
    trade_spacing_score,
    callout,
    site,
    killer_x,
    killer_y,
    victim_x,
    victim_y
FROM kills
WHERE first_duel = TRUE;

CREATE OR REPLACE VIEW v_first_duel_summary AS
SELECT
    killer_team_id,
    COUNT(*) AS first_duels,
    SUM(CASE WHEN weapon_category = 'Long-Range Sniper' THEN 1 ELSE 0 END) AS sniper_first_duels,
    ROUND(AVG(distance), 1) AS avg_distance,
    ROUND(AVG(CASE WHEN traded THEN 1.0 ELSE 0.0 END) * 100, 1) AS traded_rate_pct
FROM kills
WHERE first_duel = TRUE
GROUP BY killer_team_id;

CREATE OR REPLACE VIEW v_sniper_kills AS
SELECT
    id AS kill_id,
    round_no,
    t,
    killer_id,
    killer_name,
    killer_team_id,
    victim_id,
    victim_name,
    victim_team_id,
    weapon,
    distance,
    first_duel,
    traded,
    callout,
    site,
    killer_x,
    killer_y,
    victim_x,
    victim_y
FROM kills
WHERE weapon_category = 'Long-Range Sniper';

CREATE OR REPLACE VIEW v_utility_casts AS
SELECT
    round_no,
    team_id,
    side,
    player_id,
    player_name,
    role,
    agent,
    ability,
    utility_type,
    callout,
    site,
    COUNT(*) AS casts,
    ROUND(AVG(t), 2) AS avg_t
FROM utility_casts
GROUP BY round_no, team_id, side, player_id, player_name, role, agent, ability, utility_type, callout, site;

CREATE OR REPLACE VIEW v_utility_type_summary AS
SELECT
    side,
    utility_type,
    COUNT(*) AS casts,
    COUNT(DISTINCT round_no) AS rounds_with_cast,
    ROUND(AVG(t), 2) AS avg_cast_time
FROM utility_casts
GROUP BY side, utility_type;

CREATE OR REPLACE VIEW v_execute_sequences AS
SELECT
    id,
    round_no,
    team_id,
    side,
    site,
    name,
    phase,
    round_size AS casts,
    ROUND(start_t, 2) AS start_t,
    ROUND(end_t, 2) AS end_t,
    ROUND(end_t - start_t, 2) AS duration_s,
    callout,
    plant_linked
FROM sequences;

CREATE OR REPLACE VIEW v_site_pressure AS
SELECT
    site,
    COUNT(*) AS rounds_played,
    SUM(CASE WHEN planted THEN 1 ELSE 0 END) AS planted_rounds,
    ROUND(AVG(CASE WHEN planted THEN plant_time END), 1) AS avg_plant_time,
    ROUND(AVG(CASE WHEN planted THEN 1.0 ELSE 0.0 END) * 100, 1) AS plant_rate_pct,
    SUM(CASE WHEN attack_won THEN 1 ELSE 0 END) AS attack_wins,
    ROUND(AVG(CASE WHEN attack_won THEN 1.0 ELSE 0.0 END) * 100, 1) AS attack_win_rate_pct
FROM v_round_economy
WHERE site IS NOT NULL
GROUP BY site;

CREATE OR REPLACE VIEW v_player_impact AS
WITH kill_stats AS (
    SELECT
        killer_id AS player_id,
        COUNT(*) AS kills,
        SUM(CASE WHEN first_duel THEN 1 ELSE 0 END) AS first_kills,
        SUM(CASE WHEN weapon_category = 'Long-Range Sniper' THEN 1 ELSE 0 END) AS sniper_kills,
        ROUND(AVG(distance), 1) AS avg_kill_distance
    FROM kills
    GROUP BY killer_id
),
death_stats AS (
    SELECT
        victim_id AS player_id,
        COUNT(*) AS deaths,
        SUM(CASE WHEN traded THEN 1 ELSE 0 END) AS traded_deaths
    FROM kills
    GROUP BY victim_id
)
SELECT
    p.player_id,
    p.name,
    p.team_id,
    p.team_short,
    p.role,
    p.agent,
    COALESCE(k.kills, 0) AS kills,
    COALESCE(d.deaths, 0) AS deaths,
    COALESCE(k.first_kills, 0) AS first_kills,
    COALESCE(k.sniper_kills, 0) AS sniper_kills,
    COALESCE(d.traded_deaths, 0) AS traded_deaths,
    COALESCE(k.avg_kill_distance, 0) AS avg_kill_distance,
    ROUND((COALESCE(k.kills, 0) + 0.35 * COALESCE(d.traded_deaths, 0) + 0.15 * (24 - COALESCE(d.deaths, 0))) / 24.0 * 10, 2) AS impact_index
FROM players p
LEFT JOIN kill_stats k ON k.player_id = p.player_id
LEFT JOIN death_stats d ON d.player_id = p.player_id;

CREATE OR REPLACE VIEW v_rotation_events AS
SELECT
    round_no,
    player_id,
    player_name,
    team_id,
    role,
    anchor_site,
    hit_site,
    trigger_t,
    trigger_kind,
    trigger_callout,
    ROUND(displacement_px, 1) AS displacement_px,
    ROUND(avg_speed_px_s, 1) AS avg_speed_px_s,
    over_rotated,
    threshold_px_s,
    ROUND(delay_s, 2) AS delay_s
FROM rotation_events;

CREATE OR REPLACE VIEW v_rotation_profiles AS
SELECT
    player_id,
    player_name,
    team_id,
    role,
    anchor_site,
    rounds_evaluated,
    ROUND(avg_speed_px_s, 1) AS avg_speed_px_s,
    ROUND(max_speed_px_s, 1) AS max_speed_px_s,
    over_rotation_count,
    ROUND(over_rotation_rate * 100, 1) AS over_rotation_rate_pct,
    label
FROM rotation_profiles;

CREATE OR REPLACE VIEW v_round_site_executes AS
SELECT
    round_no,
    site,
    team_id,
    phase,
    name,
    ROUND(start_t, 1) AS start_t,
    ROUND(end_t, 1) AS end_t
FROM sequences
WHERE side = 'attack';
