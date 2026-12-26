use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, PartialEq)]
pub enum Arg { Dev(usize), Num(i64) }

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Edge { A, B, P, F }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Join { Ld, And, Or }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Cmp { Eq, Ne, Gt, Ge, Lt, Le }

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Calc { Mov, Inc, Dec, Add, Sub, Mul, Div, Alt, Zrst }

#[derive(Clone, Debug)]
pub enum Op {
    Contact(Join, Edge, usize),
    Compare(Join, Cmp, Arg, Arg),
    Anb, Orb, Mps, Mrd, Mpp, Inv, Mep, Mef,
    Out(usize), Set(usize), Rst(usize), Pls(usize), Plf(usize),
    /// (デバイス, 設定値, 単位ms, 積算)
    Timer(usize, Arg, u64, bool),
    Counter(usize, Arg),
    /// (命令, 立上り時のみ, 入力, 書込先)
    Apply(Calc, bool, Vec<Arg>, usize),
    Mc(u8, usize), Mcr(u8),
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

/// X000とX0は同じデバイスとして扱う。
pub fn key(name: &str) -> String {
    let up = name.to_ascii_uppercase();
    let (head, num) = up.split_at(head_len(&up));
    match num.parse::<u64>() {
        Ok(n) if !head.is_empty() => format!("{head}{n}"),
        _ => up,
    }
}
fn head_len(up: &str) -> usize { up.find(|c: char| c.is_ascii_digit()).unwrap_or(up.len()) }
fn head(name: &str) -> &str { name.trim_end_matches(|c: char| c.is_ascii_digit()) }
/// 特殊リレー: 常時ON/OFF、初回パルス、クロックのみ対応(FX5のSMと、FX互換のM8000番台)
const SPECIAL: [&str; 12] = ["SM400", "SM401", "SM402", "SM403", "SM410", "SM412", "M8000", "M8001", "M8002", "M8003", "M8012", "M8013"];
fn special(name: &str) -> bool { SPECIAL.contains(&key(name).as_str()) }
/// 対応しているデバイス名か。X・Yは8進数。
fn valid(name: &str) -> bool {
    let up = name.to_ascii_uppercase();
    let (h, n) = up.split_at(head_len(&up));
    if n.is_empty() || !n.bytes().all(|b| b.is_ascii_digit()) { return false; }
    let Ok(v) = n.parse::<u32>() else { return false };
    match h {
        "X" | "Y" => n.bytes().all(|b| b < b'8'),
        "M" => v < 8000 || special(&up),
        "SM" => special(&up),
        "L" | "B" | "S" | "F" | "T" | "ST" | "C" | "D" | "W" | "R" => true,
        _ => false,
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
    fn prefix(&self, d: usize) -> &str { head(&self.names[d]) }
    /// 外部から操作する入力: 読まれるだけのビットデバイス。
    pub fn inputs(&self) -> Vec<usize> {
        self.read.iter().copied()
            .filter(|d| !self.written.contains(d) && matches!(self.prefix(*d), "X" | "M" | "L" | "B" | "S") && !special(&self.names[*d]))
            .collect()
    }
    /// 定数(K10, HFF)かワードの読み出し(D, T, Cの現在値)。
    fn arg(&mut self, s: &str) -> Option<Arg> {
        let up = s.to_ascii_uppercase();
        if let Some(n) = up.strip_prefix('K') { return n.parse().ok().map(Arg::Num); }
        if let Some(n) = up.strip_prefix('H') { return i64::from_str_radix(n, 16).ok().map(Arg::Num); }
        if !valid(&up) || !matches!(head(&up), "D" | "W" | "R" | "T" | "ST" | "C") { return None; }
        let d = self.dev(&up);
        self.read.insert(d);
        Some(Arg::Dev(d))
    }
    fn bit(&mut self, s: &str) -> Option<usize> {
        if !valid(s) || matches!(head(&s.to_ascii_uppercase()), "D" | "W" | "R") { return None; }
        let d = self.dev(s);
        self.read.insert(d);
        Some(d)
    }
    /// 書込先。headsに含まれる種類だけ。
    fn dest(&mut self, s: &str, heads: &[&str]) -> Option<usize> {
        let up = s.to_ascii_uppercase();
        if !valid(&up) || !heads.contains(&head(&up)) || special(&up) { return None; }
        let d = self.dev(&up);
        self.written.insert(d);
        Some(d)
    }

    pub fn parse(text: &str) -> Program {
        let mut p = Program::default();
        for (i, raw) in text.lines().enumerate() {
            let t = raw.trim().trim_start_matches('\u{feff}');
            if t.is_empty() || t.starts_with(';') { continue; }
            let mut it = t.split_whitespace();
            let op = it.next().unwrap().to_ascii_uppercase();
            if op == "END" || op == "FEND" { break; } // 以降(サブルーチン等)は未対応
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
            "LD" => Some((Ld, Edge::A)), "LDI" => Some((Ld, Edge::B)), "LDP" => Some((Ld, Edge::P)), "LDF" => Some((Ld, Edge::F)),
            "AND" => Some((And, Edge::A)), "ANI" => Some((And, Edge::B)), "ANDP" => Some((And, Edge::P)), "ANDF" => Some((And, Edge::F)),
            "OR" => Some((Or, Edge::A)), "ORI" => Some((Or, Edge::B)), "ORP" => Some((Or, Edge::P)), "ORF" => Some((Or, Edge::F)),
            _ => None,
        };
        if let Some((j, e)) = contact {
            if a.len() != 1 { return None; }
            return Some(Op::Contact(j, e, self.bit(&a[0])?));
        }
        // 比較接点: LD>= AND<> など。16ビットのみ
        for (lead, j) in [("LD", Ld), ("AND", And), ("OR", Or)] {
            if let Some(rest) = op.strip_prefix(lead) {
                let c = match rest.trim_end_matches("_U") { "=" => Cmp::Eq, "<>" => Cmp::Ne, ">" => Cmp::Gt, ">=" => Cmp::Ge, "<" => Cmp::Lt, "<=" => Cmp::Le, _ => continue };
                if a.len() != 2 { return None; }
                let x = self.arg(&a[0])?;
                let y = self.arg(&a[1])?;
                return Some(Op::Compare(j, c, x, y));
            }
        }
        const BITS: &[&str] = &["Y", "M", "L", "B", "S", "F"];
        match (op, a.len()) {
            ("ANB", 0) => Some(Op::Anb), ("ORB", 0) => Some(Op::Orb),
            ("MPS", 0) => Some(Op::Mps), ("MRD", 0) => Some(Op::Mrd), ("MPP", 0) => Some(Op::Mpp),
            ("INV", 0) => Some(Op::Inv), ("MEP", 0) => Some(Op::Mep), ("MEF", 0) => Some(Op::Mef),
            ("OUT" | "OUTH" | "OUTHS", 2) => {
                let preset = self.arg(&a[1])?;
                let d = self.dest(&a[0], &["T", "ST", "C"])?;
                if self.prefix(d) == "C" { return (op == "OUT").then_some(Op::Counter(d, preset)); }
                let unit = match op { "OUT" => 100, "OUTH" => 10, _ => 1 };
                Some(Op::Timer(d, preset, unit, self.prefix(d) == "ST"))
            }
            ("OUT", 1) => Some(Op::Out(self.dest(&a[0], BITS)?)),
            ("SET", 1) => Some(Op::Set(self.dest(&a[0], BITS)?)),
            ("RST", 1) => Some(Op::Rst(self.dest(&a[0], &["Y", "M", "L", "B", "S", "F", "T", "ST", "C", "D", "W", "R"])?)),
            ("PLS", 1) => Some(Op::Pls(self.dest(&a[0], BITS)?)),
            ("PLF", 1) => Some(Op::Plf(self.dest(&a[0], BITS)?)),
            ("MC", 2) => Some(Op::Mc(level(&a[0])?, self.dest(&a[1], &["Y", "M", "L", "B"])?)),
            ("MCR", 1) => Some(Op::Mcr(level(&a[0])?)),
            _ => self.apply(op, a),
        }
    }

    /// 応用命令。末尾のPは立上り時だけ実行。
    fn apply(&mut self, op: &str, a: &[String]) -> Option<Op> {
        use Calc::*;
        let find = |s: &str| [("MOV", Mov, 2), ("INC", Inc, 1), ("DEC", Dec, 1), ("ADD", Add, 3), ("SUB", Sub, 3), ("MUL", Mul, 3), ("DIV", Div, 3), ("ALT", Alt, 1), ("ZRST", Zrst, 2)]
            .into_iter().find(|x| x.0 == s);
        let (name, pulse) = match find(op) { Some(_) => (op, false), None => (op.strip_suffix('P')?, true) };
        let (_, calc, n) = find(name)?;
        if a.len() != n { return None; }
        const WORDS: &[&str] = &["D", "W", "R"];
        let (args, d) = match calc {
            Inc | Dec => (vec![], self.dest(&a[0], WORDS)?),
            Alt => (vec![], self.dest(&a[0], &["Y", "M", "L", "B", "S"])?),
            Zrst => {
                // 範囲内のデバイスをまとめてリセットする
                let (x, y) = (key(&a[0]), key(&a[1]));
                let (h, from) = x.split_at(head_len(&x));
                let (h2, to) = y.split_at(head_len(&y));
                let radix = if h == "X" || h == "Y" { 8 } else { 10 };
                let (from, to) = (u32::from_str_radix(from, radix).ok()?, u32::from_str_radix(to, radix).ok()?);
                if h != h2 || from > to || to - from >= 1000 { return None; }
                let mut list = Vec::new();
                for n in from..=to {
                    let name = if radix == 8 { format!("{h}{n:o}") } else { format!("{h}{n}") };
                    list.push(Arg::Dev(self.dest(&name, &["Y", "M", "L", "B", "S", "T", "ST", "C", "D", "W", "R"])?));
                }
                let Some(Arg::Dev(first)) = list.first().cloned() else { return None };
                (list, first)
            }
            Mov => { let x = self.arg(&a[0])?; (vec![x], self.dest(&a[1], WORDS)?) }
            _ => { let (x, y) = (self.arg(&a[0])?, self.arg(&a[1])?); (vec![x, y], self.dest(&a[2], WORDS)?) }
        };
        Some(Op::Apply(calc, pulse, args, d))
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
                Op::Anb | Op::Orb => { need = 2; }
                Op::Mps => { need = 1; mps += 1; }
                Op::Mrd | Op::Mpp => {
                    if mps == 0 { bad.push((*line, "MPSがありません".to_string())); continue; }
                    if *op_is_mpp(op) { mps -= 1; }
                    depth = depth.max(1); done = false;
                }
                Op::Mcr(_) => { done = true; }
                Op::Inv | Op::Mep | Op::Mef => need = 1,
                _ => { need = 1; done = true; }
            }
            if depth < need { bad.push((*line, "回路のつながりが不正です(LDが不足)".to_string())); }
            if matches!(op, Op::Anb | Op::Orb) { depth = depth.saturating_sub(1); }
        }
        self.errors.extend(bad);
    }
}
fn level(s: &str) -> Option<u8> { s.to_ascii_uppercase().strip_prefix('N')?.parse().ok().filter(|n| *n < 8) }
fn op_is_mpp(op: &Op) -> &'static bool { if matches!(op, Op::Mpp) { &true } else { &false } }

#[derive(Clone, PartialEq, Eq, Hash, Default, Debug)]
pub struct State {
    pub bits: Vec<bool>,
    pub words: Vec<i64>,
    /// タイマの経過ms / カウンタの現在値(wordsには単位ごとの現在値を持つ)
    pub acc: Vec<u64>,
    /// タイマが計時中
    pub running: Vec<bool>,
    /// 命令ごとの前回値(微分用)
    pub prev: Vec<bool>,
    pub first: bool,
    /// クロック用の経過ms
    pub clock: u64,
    /// 次の番号のワード(MUL/DIVの上位・余り)
    next: Vec<Option<usize>>,
}

pub struct Scan { pub lines: Vec<(usize, bool)> }

impl State {
    pub fn new(p: &Program) -> State {
        let n = p.names.len();
        State { bits: vec![false; n], words: vec![0; n], acc: vec![0; n], running: vec![false; n], prev: vec![false; p.ops.len()], first: true, clock: 0,
            next: p.names.iter().map(|n| { let k = key(n); let (h, v) = k.split_at(head_len(&k)); v.parse::<u32>().ok().and_then(|v| p.find(&format!("{h}{}", v + 1))) }).collect() }
    }
    fn get(&self, a: &Arg) -> i64 { match a { Arg::Num(n) => *n, Arg::Dev(d) => self.words[*d] } }
    fn clear(&mut self, d: usize) { self.bits[d] = false; self.acc[d] = 0; self.running[d] = false; self.words[d] = 0; }
    fn pair(&mut self, d: usize, v: i64) { if let Some(n) = self.next[d] { self.words[n] = v } }
    /// 16ビット符号付きで演算する。
    fn calc(&mut self, calc: Calc, args: &[Arg], d: usize) {
        let wrap = |v: i64| v as i16 as i64;
        match calc {
            Calc::Mov => self.words[d] = wrap(self.get(&args[0])),
            Calc::Inc => self.words[d] = wrap(self.words[d] + 1),
            Calc::Dec => self.words[d] = wrap(self.words[d] - 1),
            Calc::Add => self.words[d] = wrap(self.get(&args[0]) + self.get(&args[1])),
            Calc::Sub => self.words[d] = wrap(self.get(&args[0]) - self.get(&args[1])),
            // 積は32ビット(下位, 上位)、除算は商と余り。次の番号のワードを使っていれば書く
            Calc::Mul => { let v = self.get(&args[0]) * self.get(&args[1]); self.words[d] = wrap(v); self.pair(d, wrap(v >> 16)) }
            Calc::Div => { let (x, y) = (self.get(&args[0]), self.get(&args[1])); if y != 0 { self.words[d] = wrap(x / y); self.pair(d, wrap(x % y)) } }
            Calc::Alt => self.bits[d] = !self.bits[d],
            Calc::Zrst => for a in args { if let Arg::Dev(d) = a { self.clear(*d) } },
        }
    }

    /// 1スキャン実行。dtは経過ms。
    pub fn scan(&mut self, p: &Program, dt: u64) -> Scan {
        self.clock = (self.clock + dt) % 60_000;
        for (i, name) in p.names.iter().enumerate() {
            match key(name).as_str() {
                "SM400" | "M8000" => self.bits[i] = true,
                "SM401" | "M8001" => self.bits[i] = false,
                "SM402" | "M8002" => self.bits[i] = self.first,
                "SM403" | "M8003" => self.bits[i] = !self.first,
                "SM410" | "M8012" => self.bits[i] = self.clock % 100 >= 50,
                "SM412" | "M8013" => self.bits[i] = self.clock % 1000 >= 500,
                _ => {}
            }
        }
        let mut stack: Vec<bool> = Vec::new();
        let mut mps: Vec<bool> = Vec::new();
        // マスタコントロール: (ネスト番号, 有効か)
        let mut master: Vec<(u8, bool)> = Vec::new();
        let mut done = false;
        let mut lines = Vec::new();
        for (idx, (line, op)) in p.ops.iter().enumerate() {
            let power = master.last().map_or(true, |m| m.1);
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
                    lines.push((*line, v && power));
                }
                Op::Compare(j, c, x, y) => {
                    let (x, y) = (self.get(x), self.get(y));
                    let v = match c { Cmp::Eq => x == y, Cmp::Ne => x != y, Cmp::Gt => x > y, Cmp::Ge => x >= y, Cmp::Lt => x < y, Cmp::Le => x <= y };
                    join(&mut stack, *j, v, &mut done);
                    lines.push((*line, v && power));
                }
                Op::Anb | Op::Orb => {
                    let b = stack.pop().unwrap_or(false);
                    if let Some(a) = stack.last_mut() { if matches!(op, Op::Anb) { *a &= b } else { *a |= b } }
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
                Op::Mcr(n) => { master.retain(|m| m.0 < *n); done = true; }
                _ => {
                    done = true;
                    let c = top && power;
                    let before = self.prev[idx];
                    let rose = c && !before;
                    let shown = match op {
                        Op::Out(d) => { self.bits[*d] = c; c }
                        Op::Set(d) => { if c { self.bits[*d] = true } c }
                        Op::Rst(d) => { if c { self.clear(*d) } c }
                        Op::Pls(d) | Op::Plf(d) => {
                            self.bits[*d] = if matches!(op, Op::Pls(_)) { rose } else { !c && before };
                            self.prev[idx] = c;
                            self.bits[*d]
                        }
                        Op::Mc(n, d) => { self.bits[*d] = c; master.push((*n, c)); c }
                        Op::Timer(d, preset, unit, retentive) => {
                            let limit = self.get(preset).max(0) as u64 * unit;
                            if c {
                                if self.running[*d] { self.acc[*d] = (self.acc[*d] + dt).min(limit) }
                                self.bits[*d] = self.acc[*d] >= limit;
                            } else if !retentive {
                                self.acc[*d] = 0;
                                self.bits[*d] = false;
                            }
                            self.running[*d] = c && !self.bits[*d];
                            self.words[*d] = (self.acc[*d].min(limit) / unit) as i64;
                            self.bits[*d]
                        }
                        // カウンタはRSTするまで値を保つ
                        Op::Counter(d, preset) => {
                            let limit = self.get(preset).max(0) as u64;
                            if rose { self.acc[*d] = (self.acc[*d] + 1).min(limit.max(1)) }
                            self.prev[idx] = c;
                            if self.acc[*d] >= limit && self.acc[*d] > 0 { self.bits[*d] = true }
                            self.words[*d] = self.acc[*d] as i64;
                            self.bits[*d]
                        }
                        Op::Apply(calc, pulse, args, d) => {
                            if c && (!pulse || rose) { self.calc(*calc, args, *d) }
                            self.prev[idx] = c;
                            c
                        }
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
