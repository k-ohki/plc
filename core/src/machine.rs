use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, PartialEq)]
pub enum Arg { Dev(usize), Num(i64) }

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Edge { A, B, P, F }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Join { Ld, And, Or }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Cmp { Eq, Ne, Gt, Ge, Lt, Le }

#[derive(Clone, Debug)]
pub enum Op {
    Contact(Join, Edge, usize),
    Compare(Join, Cmp, Arg, Arg),
    Anl, Orl, Mps, Mrd, Mpp, Inv, Mep, Mef,
    Out(usize), Oub(usize), Set(usize), Res(usize), Difu(usize), Difd(usize), Keep(usize),
    Timer(usize, Arg, u64),
    Counter(usize, Arg, usize),
    Mov(Arg, usize), Inc(usize), Dec(usize),
}

#[derive(Default)]
pub struct Program {
    pub ops: Vec<(usize, Op)>,
    pub names: Vec<String>,
    /// (行番号, 内容)。1件でもあれば結果は信用できない。
    pub errors: Vec<(usize, String)>,
    keys: BTreeMap<String, usize>,
    pub written: BTreeSet<usize>,
    pub read: BTreeSet<usize>,
}

/// R000とR0は同じデバイスとして扱う。
pub fn key(name: &str) -> String {
    let up = name.to_ascii_uppercase();
    let split = up.find(|c: char| c.is_ascii_digit()).unwrap_or(up.len());
    let (head, num) = up.split_at(split);
    match num.parse::<u64>() {
        Ok(n) if !head.is_empty() => format!("{head}{n}"),
        _ => up,
    }
}

impl Program {
    pub fn dev(&mut self, name: &str) -> usize {
        let k = key(name);
        if let Some(&i) = self.keys.get(&k) { return i; }
        self.names.push(name.to_ascii_uppercase());
        self.keys.insert(k, self.names.len() - 1);
        self.names.len() - 1
    }
    pub fn find(&self, name: &str) -> Option<usize> { self.keys.get(&key(name)).copied() }
    fn prefix(&self, d: usize) -> &str { self.names[d].trim_end_matches(|c: char| c.is_ascii_digit()) }
    /// 外部から操作する入力: 読まれるだけのビットデバイス。
    pub fn inputs(&self) -> Vec<usize> {
        self.read.iter().copied()
            .filter(|d| !self.written.contains(d) && matches!(self.prefix(*d), "R" | "MR" | "B" | "LR"))
            .collect()
    }
    fn arg(&mut self, s: &str) -> Option<Arg> {
        if let Some(n) = s.strip_prefix('#') { return n.parse().ok().map(Arg::Num); }
        if let Ok(n) = s.parse::<i64>() { return Some(Arg::Num(n)); }
        if !s.starts_with(|c: char| c.is_ascii_alphabetic()) { return None; }
        let d = self.dev(s);
        self.read.insert(d);
        Some(Arg::Dev(d))
    }

    pub fn parse(text: &str) -> Program {
        let mut p = Program::default();
        for (i, raw) in text.lines().enumerate() {
            let t = raw.trim().trim_start_matches('\u{feff}');
            if t.is_empty() || t.starts_with(';') || t.to_ascii_uppercase().starts_with("DEVICE:") { continue; }
            let mut it = t.split_whitespace();
            let op = it.next().unwrap().to_ascii_uppercase();
            if op == "END" || op == "ENDH" { break; } // 以降(サブルーチン等)は未対応
            let args: Vec<String> = it.map(|s| s.to_string()).collect();
            match p.instruction(&op, &args) {
                Some(o) => p.ops.push((i, o)),
                None => p.errors.push((i, format!("未対応または書式不明の命令: {t}"))),
            }
        }
        p.check_stack();
        p
    }

    fn instruction(&mut self, op: &str, a: &[String]) -> Option<Op> {
        use Join::*;
        let contact = match op {
            "LD" => Some((Ld, Edge::A)), "LDB" => Some((Ld, Edge::B)), "LDP" => Some((Ld, Edge::P)), "LDF" => Some((Ld, Edge::F)),
            "AND" => Some((And, Edge::A)), "ANB" => Some((And, Edge::B)), "ANP" => Some((And, Edge::P)), "ANF" => Some((And, Edge::F)),
            "OR" => Some((Or, Edge::A)), "ORB" => Some((Or, Edge::B)), "ORP" => Some((Or, Edge::P)), "ORF" => Some((Or, Edge::F)),
            _ => None,
        };
        if let Some((j, e)) = contact {
            if a.len() != 1 { return None; }
            let Arg::Dev(d) = self.arg(&a[0])? else { return None };
            // 特殊リレーは常時ON/OFF/初回パルスのみ対応
            if self.prefix(d) == "CM" || (self.prefix(d) == "CR" && !matches!(key(&a[0]).as_str(), "CR2002" | "CR2003" | "CR2008")) { return None; }
            return Some(Op::Contact(j, e, d));
        }
        // 比較接点: LD>= AND<> など。16ビットのみ
        for (head, j) in [("LD", Ld), ("AND", And), ("OR", Or)] {
            if let Some(rest) = op.strip_prefix(head) {
                let rest = rest.trim_end_matches(".U").trim_end_matches(".S");
                let c = match rest { "=" => Cmp::Eq, "<>" => Cmp::Ne, ">" => Cmp::Gt, ">=" => Cmp::Ge, "<" => Cmp::Lt, "<=" => Cmp::Le, _ => continue };
                if a.len() != 2 { return None; }
                let x = self.arg(&a[0])?;
                let y = self.arg(&a[1])?;
                return Some(Op::Compare(j, c, x, y));
            }
        }
        match (op, a.len()) {
            ("ANL", 0) => Some(Op::Anl), ("ORL", 0) => Some(Op::Orl),
            ("MPS", 0) => Some(Op::Mps), ("MRD", 0) => Some(Op::Mrd), ("MPP", 0) => Some(Op::Mpp),
            ("CON" | "INV", 0) => Some(Op::Inv), ("MEP", 0) => Some(Op::Mep), ("MEF", 0) => Some(Op::Mef),
            ("OUT" | "OUB" | "SET" | "RES" | "DIFU" | "DIFD" | "KEEP" | "INC" | "DEC" | "INC.U" | "DEC.U", 1) => {
                let d = self.dev(&a[0]);
                self.written.insert(d);
                Some(match op { "OUT" => Op::Out(d), "OUB" => Op::Oub(d), "SET" => Op::Set(d), "RES" => Op::Res(d), "DIFU" => Op::Difu(d), "DIFD" => Op::Difd(d), "KEEP" => Op::Keep(d), "INC" | "INC.U" => Op::Inc(d), _ => Op::Dec(d) })
            }
            ("TMR" | "TMH" | "TMS", 2) => {
                let d = self.dev(&a[0]);
                self.written.insert(d);
                let unit = match op { "TMR" => 100, "TMH" => 10, _ => 1 };
                Some(Op::Timer(d, self.arg(&a[1])?, unit))
            }
            ("CNT" | "C", 3) => {
                let d = self.dev(&a[0]);
                self.written.insert(d);
                let preset = self.arg(&a[1])?;
                let Arg::Dev(input) = self.arg(&a[2])? else { return None };
                Some(Op::Counter(d, preset, input))
            }
            ("MOV" | "MOV.U" | "MOV.S", 2) => {
                let src = self.arg(&a[0])?;
                let d = self.dev(&a[1]);
                self.written.insert(d);
                Some(Op::Mov(src, d))
            }
            _ => None,
        }
    }

    /// 回路のつながりが壊れていないか確認する。
    fn check_stack(&mut self) {
        let (mut depth, mut mps, mut done) = (0usize, 0usize, false);
        let mut bad = Vec::new();
        for (line, op) in &self.ops {
            let mut need = 0;
            match op {
                Op::Contact(j, ..) | Op::Compare(j, ..) => {
                    if *j == Join::Ld { if done && mps == 0 { depth = 0; } depth += 1; } else { need = 1; }
                    done = false;
                }
                Op::Anl | Op::Orl => { need = 2; }
                Op::Mps => { need = 1; mps += 1; }
                Op::Mrd | Op::Mpp => {
                    if mps == 0 { bad.push((*line, "MPSがありません".to_string())); continue; }
                    if *op_is_mpp(op) { mps -= 1; }
                    depth = depth.max(1); done = false;
                }
                Op::Keep(_) => { need = 2; done = true; }
                Op::Inv | Op::Mep | Op::Mef => need = 1,
                _ => { need = 1; done = true; }
            }
            if depth < need { bad.push((*line, "回路のつながりが不正です(LDが不足)".to_string())); }
            if matches!(op, Op::Anl | Op::Orl) { depth = depth.saturating_sub(1); }
        }
        self.errors.extend(bad);
    }
}
fn op_is_mpp(op: &Op) -> &'static bool { if matches!(op, Op::Mpp) { &true } else { &false } }

#[derive(Clone, PartialEq, Eq, Hash, Default, Debug)]
pub struct State {
    pub bits: Vec<bool>,
    pub words: Vec<i64>,
    /// タイマの経過ms / カウンタの現在値
    pub acc: Vec<u64>,
    /// タイマが計時中
    pub running: Vec<bool>,
    /// 命令ごとの前回値(微分用)
    pub prev: Vec<bool>,
    pub first: bool,
}

pub struct Scan { pub lines: Vec<(usize, bool)> }

impl State {
    pub fn new(p: &Program) -> State {
        let n = p.names.len();
        State { bits: vec![false; n], words: vec![0; n], acc: vec![0; n], running: vec![false; n], prev: vec![false; p.ops.len()], first: true }
    }
    fn get(&self, a: &Arg) -> i64 { match a { Arg::Num(n) => *n, Arg::Dev(d) => self.words[*d] } }

    /// 1スキャン実行。dtは経過ms。
    pub fn scan(&mut self, p: &Program, dt: u64) -> Scan {
        for (i, name) in p.names.iter().enumerate() {
            match key(name).as_str() { "CR2002" => self.bits[i] = true, "CR2003" => self.bits[i] = false, "CR2008" => self.bits[i] = self.first, _ => {} }
        }
        let mut stack: Vec<bool> = Vec::new();
        let mut mps: Vec<bool> = Vec::new();
        let mut done = false;
        let mut lines = Vec::new();
        for (idx, (line, op)) in p.ops.iter().enumerate() {
            let top = stack.last().copied().unwrap_or(false);
            let join = |stack: &mut Vec<bool>, j: Join, v: bool, done: &mut bool| {
                match j {
                    Join::Ld => { if *done && mps.is_empty() { stack.clear(); } stack.push(v); }
                    Join::And => if let Some(t) = stack.last_mut() { *t &= v },
                    Join::Or => if let Some(t) = stack.last_mut() { *t |= v },
                }
                *done = false;
            };
            match op {
                Op::Contact(j, e, d) => {
                    let now = self.bits[*d];
                    let before = self.prev[idx];
                    let v = match e { Edge::A => now, Edge::B => !now, Edge::P => now && !before, Edge::F => !now && before };
                    self.prev[idx] = now;
                    join(&mut stack, *j, v, &mut done);
                    lines.push((*line, v));
                }
                Op::Compare(j, c, x, y) => {
                    let (x, y) = (self.get(x), self.get(y));
                    let v = match c { Cmp::Eq => x == y, Cmp::Ne => x != y, Cmp::Gt => x > y, Cmp::Ge => x >= y, Cmp::Lt => x < y, Cmp::Le => x <= y };
                    join(&mut stack, *j, v, &mut done);
                    lines.push((*line, v));
                }
                Op::Anl | Op::Orl => {
                    let b = stack.pop().unwrap_or(false);
                    if let Some(a) = stack.last_mut() { if matches!(op, Op::Anl) { *a &= b } else { *a |= b } }
                }
                Op::Mps => mps.push(top),
                Op::Mrd | Op::Mpp => {
                    let v = if matches!(op, Op::Mpp) { mps.pop() } else { mps.last().copied() }.unwrap_or(false);
                    match stack.last_mut() { Some(t) => *t = v, None => stack.push(v) }
                    done = false;
                }
                Op::Inv => if let Some(t) = stack.last_mut() { *t = !*t },
                Op::Mep | Op::Mef => {
                    let before = self.prev[idx];
                    self.prev[idx] = top;
                    if let Some(t) = stack.last_mut() { *t = if matches!(op, Op::Mep) { top && !before } else { !top && before } }
                }
                Op::Keep(d) => {
                    let reset = stack.pop().unwrap_or(false);
                    let set = stack.last().copied().unwrap_or(false);
                    if reset { self.bits[*d] = false } else if set { self.bits[*d] = true }
                    done = true;
                    lines.push((*line, self.bits[*d]));
                }
                _ => {
                    done = true;
                    let c = top;
                    let shown = match op {
                        Op::Out(d) => { self.bits[*d] = c; c }
                        Op::Oub(d) => { self.bits[*d] = !c; !c }
                        Op::Set(d) => { if c { self.bits[*d] = true } c }
                        Op::Res(d) => { if c { self.bits[*d] = false; self.acc[*d] = 0; self.running[*d] = false; self.words[*d] = 0; } c }
                        Op::Difu(d) | Op::Difd(d) => {
                            let before = self.prev[idx];
                            self.bits[*d] = if matches!(op, Op::Difu(_)) { c && !before } else { !c && before };
                            self.prev[idx] = c;
                            self.bits[*d]
                        }
                        Op::Timer(d, preset, unit) => {
                            let limit = self.get(preset).max(0) as u64 * unit;
                            if c {
                                if self.running[*d] { self.acc[*d] = (self.acc[*d] + dt).min(limit) } else if !self.bits[*d] { self.acc[*d] = 0 }
                                self.bits[*d] = self.acc[*d] >= limit;
                            } else {
                                self.acc[*d] = 0;
                                self.bits[*d] = false;
                            }
                            self.running[*d] = c && !self.bits[*d];
                            self.bits[*d]
                        }
                        Op::Counter(d, preset, input) => {
                            let now = self.bits[*input];
                            let limit = self.get(preset).max(0) as u64;
                            if !c { self.acc[*d] = 0 } else if now && !self.prev[idx] { self.acc[*d] = (self.acc[*d] + 1).min(limit) }
                            self.prev[idx] = now;
                            self.bits[*d] = c && self.acc[*d] >= limit;
                            self.bits[*d]
                        }
                        Op::Mov(src, d) => { if c { self.words[*d] = self.get(src) } c }
                        Op::Inc(d) => { if c { self.words[*d] = (self.words[*d] + 1) & 0xffff } c }
                        Op::Dec(d) => { if c { self.words[*d] = (self.words[*d] - 1) & 0xffff } c }
                        _ => c,
                    };
                    lines.push((*line, shown));
                }
            }
        }
        self.first = false;
        Scan { lines }
    }
}
