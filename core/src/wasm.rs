//! JavaScriptとの受け渡し。1行1項目のテキストでやり取りする。
use crate::explore::{explore, Event};
use crate::machine::{Arg, Op, Program, State};
use std::cell::RefCell;

thread_local! {
    static SIM: RefCell<(Program, State)> = RefCell::new((Program::default(), State::default()));
    static OUT: RefCell<String> = RefCell::new(String::new());
}

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v = vec![0u8; len].into_boxed_slice();
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}
#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 { OUT.with(|o| o.borrow().as_ptr()) }

/// alloc(len)で確保した領域の文字列を受け取る。
unsafe fn take(ptr: *mut u8, len: usize) -> String {
    let b = Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len));
    String::from_utf8_lossy(&b).into_owned()
}
fn give(s: String) -> usize { OUT.with(|o| { *o.borrow_mut() = s; o.borrow().len() }) }

/// # Safety
/// ptrはalloc(len)の戻り値であること。
#[no_mangle]
pub unsafe extern "C" fn load(ptr: *mut u8, len: usize) -> usize {
    let p = Program::parse(&take(ptr, len));
    let mut out = String::new();
    for (i, m) in &p.errors { out += &format!("error\t{i}\t{m}\n"); }
    for d in p.inputs() { out += &format!("input\t{}\n", p.names[d]); }
    SIM.with(|s| { let st = State::new(&p); *s.borrow_mut() = (p, st) });
    give(out)
}

/// 入力: ON中のデバイス名と、満了させるタイマ名(!付き)を空白区切りで渡す。
/// # Safety
/// ptrはalloc(len)の戻り値であること。
#[no_mangle]
pub unsafe extern "C" fn scan(ptr: *mut u8, len: usize, dt: u32) -> usize {
    let text = take(ptr, len);
    SIM.with(|s| {
        let (p, st) = &mut *s.borrow_mut();
        for d in p.inputs() { st.bits[d] = false; }
        let inputs = p.inputs();
        for w in text.split_whitespace() {
            if let Some(t) = w.strip_prefix('!') { if let Some(d) = p.find(t) { if st.running[d] { st.acc[d] = u64::MAX / 2; } } }
            else if let Some(d) = p.find(w) { if inputs.contains(&d) { st.bits[d] = true; } }
        }
        let r = st.scan(p, dt as u64);
        let mut out = String::new();
        for (d, n) in p.names.iter().enumerate() { if st.bits[d] { out += &format!("on\t{n}\n"); } }
        for (i, v) in r.lines { if v { out += &format!("line\t{i}\n"); } }
        // モニタ用: タイマ(ミリ秒)・カウンタ(回数)の現在値と設定値、ワードの値
        let value = |a: &Arg| match a { Arg::Num(n) => *n, Arg::Dev(d) => st.words[*d] };
        for (_, op) in &p.ops {
            match op {
                Op::Timer(d, preset, unit) => out += &format!("timer\t{}\t{}\t{}\n", p.names[*d], st.acc[*d].min(value(preset).max(0) as u64 * unit), value(preset).max(0) as u64 * unit),
                Op::Counter(d, preset, _) => out += &format!("counter\t{}\t{}\t{}\n", p.names[*d], st.acc[*d], value(preset).max(0)),
                Op::Mov(_, d) | Op::Inc(d) | Op::Dec(d) => out += &format!("word\t{}\t{}\n", p.names[*d], st.words[*d]),
                Op::Compare(_, _, x, y) => for a in [x, y] { if let Arg::Dev(d) = a { out += &format!("word\t{}\t{}\n", p.names[*d], st.words[*d]); } },
                _ => {}
            }
        }
        give(out)
    })
}

/// 引数: 同時ON禁止の組を「A,B」の空白区切りで渡す。
/// # Safety
/// ptrはalloc(len)の戻り値であること。
#[no_mangle]
pub unsafe extern "C" fn verify(ptr: *mut u8, len: usize) -> usize {
    let text = take(ptr, len);
    SIM.with(|s| {
        let (p, _) = &*s.borrow();
        let mut out = String::new();
        let mut rules = Vec::new();
        for pair in text.split_whitespace() {
            match pair.split_once(',').map(|(a, b)| (p.find(a), p.find(b))) {
                Some((Some(a), Some(b))) => rules.push((a, b)),
                _ => out += &format!("badrule\t{pair}\n"),
            }
        }
        let r = explore(p, &rules, 20000);
        out += &format!("summary\t{}\t{}\n", r.states, r.complete as u8);
        for f in r.findings {
            let devs: Vec<&str> = f.devices.iter().map(|&d| p.names[d].as_str()).collect();
            let trace: Vec<String> = f.trace.iter().map(|e| match e { Event::Toggle(d) => p.names[*d].clone(), Event::Expire(d) => format!("!{}", p.names[*d]) }).collect();
            out += &format!("finding\t{}\t{}\t{}\n", f.kind, devs.join(","), trace.join(" "));
        }
        give(out)
    })
}
