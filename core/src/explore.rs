//! 入力を1点ずつ変化させ、到達できる状態を幅優先で調べる。
//! タイマは時間の長さを考えず「計時中のどれかが満了する」として扱う(安全側)。
use crate::machine::{Program, State};
use std::collections::{HashMap, VecDeque};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Event { Toggle(usize), Expire(usize) }

pub struct Finding { pub kind: &'static str, pub devices: Vec<usize>, pub trace: Vec<Event> }
pub struct Report { pub states: usize, pub complete: bool, pub findings: Vec<Finding> }

pub fn explore(p: &Program, rules: &[(usize, usize)], limit: usize) -> Report {
    let inputs = p.inputs();
    let outputs: Vec<usize> = p.written.iter().copied().filter(|&d| p.names[d].starts_with('R')).collect();
    let mut findings: Vec<Finding> = Vec::new();
    let mut nodes: Vec<(State, usize, Option<Event>)> = Vec::new();
    let mut seen: HashMap<State, usize> = HashMap::new();
    let mut edges: Vec<Vec<usize>> = Vec::new();
    let mut queue = VecDeque::new();
    let mut complete = true;

    let trace = |nodes: &Vec<(State, usize, Option<Event>)>, mut i: usize, last: Option<Event>| {
        let mut t: Vec<Event> = last.into_iter().collect();
        while let Some(e) = nodes[i].2 { t.push(e); i = nodes[i].1; }
        t.reverse();
        t
    };

    // 初期状態
    let mut init = State::new(p);
    for _ in 0..10 { init.scan(p, 0); }
    seen.insert(init.clone(), 0);
    nodes.push((init, 0, None));
    edges.push(Vec::new());
    queue.push_back(0);
    let start = nodes[0].0.clone();
    for &(a, b) in rules {
        if start.bits[a] && start.bits[b] { findings.push(Finding { kind: "both", devices: vec![a, b], trace: vec![] }); }
    }

    while let Some(i) = queue.pop_front() {
        let base = nodes[i].0.clone();
        let mut events: Vec<Event> = inputs.iter().map(|&d| Event::Toggle(d)).collect();
        events.extend((0..p.names.len()).filter(|&d| base.running[d]).map(Event::Expire));
        for ev in events {
            let mut s = base.clone();
            match ev {
                Event::Toggle(d) => s.bits[d] = !s.bits[d],
                Event::Expire(d) => { s.acc[d] = u64::MAX / 2; }
            }
            let mut stable = false;
            for _ in 0..10 {
                let before = s.clone();
                s.scan(p, 0);
                // 出力どうしの同時ONは1スキャンでも検出する
                for &(a, b) in rules {
                    if s.bits[a] && s.bits[b] && p.written.contains(&a) && p.written.contains(&b)
                        && !findings.iter().any(|f| f.kind == "both" && f.devices == [a, b]) {
                        findings.push(Finding { kind: "both", devices: vec![a, b], trace: trace(&nodes, i, Some(ev)) });
                    }
                }
                if s == before { stable = true; break; }
            }
            if !stable {
                if !findings.iter().any(|f| f.kind == "unstable") {
                    findings.push(Finding { kind: "unstable", devices: vec![], trace: trace(&nodes, i, Some(ev)) });
                }
            } else {
                for &(a, b) in rules {
                    if s.bits[a] && s.bits[b] && !findings.iter().any(|f| f.kind == "both" && f.devices == [a, b]) {
                        findings.push(Finding { kind: "both", devices: vec![a, b], trace: trace(&nodes, i, Some(ev)) });
                    }
                }
            }
            let next = match seen.get(&s) {
                Some(&n) => n,
                None if nodes.len() >= limit => { complete = false; continue; }
                None => {
                    let n = nodes.len();
                    seen.insert(s.clone(), n);
                    nodes.push((s, i, Some(ev)));
                    edges.push(Vec::new());
                    queue.push_back(n);
                    n
                }
            };
            edges[i].push(next);
        }
    }

    if complete {
        let mut back = vec![Vec::new(); nodes.len()];
        for (a, list) in edges.iter().enumerate() { for &b in list { back[b].push(a); } }
        for &d in &outputs {
            if !nodes.iter().any(|n| n.0.bits[d]) {
                findings.push(Finding { kind: "never_on", devices: vec![d], trace: vec![] });
                continue;
            }
            // OFFの状態へ戻れる状態を逆向きにたどる
            let mut ok: Vec<bool> = nodes.iter().map(|n| !n.0.bits[d]).collect();
            let mut q: Vec<usize> = (0..nodes.len()).filter(|&i| ok[i]).collect();
            while let Some(i) = q.pop() { for &a in &back[i] { if !ok[a] { ok[a] = true; q.push(a); } } }
            if let Some(i) = (0..nodes.len()).find(|&i| !ok[i]) {
                findings.push(Finding { kind: "never_off", devices: vec![d], trace: trace(&nodes, i, None) });
            }
        }
    }
    Report { states: nodes.len(), complete, findings }
}
