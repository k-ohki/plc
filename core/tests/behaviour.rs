use kvcore::{explore::explore, machine::{Program, State}};

struct Rig(Program, State);
impl Rig {
    fn new(src: &str) -> Rig { let p = Program::parse(src); assert!(p.errors.is_empty(), "{:?}", p.errors); let s = State::new(&p); Rig(p, s) }
    fn set(&mut self, d: &str, v: bool) { let i = self.0.find(d).unwrap(); self.1.bits[i] = v; }
    fn run(&mut self, dt: u64) { self.1.scan(&self.0, dt); }
    fn on(&self, d: &str) -> bool { self.1.bits[self.0.find(d).unwrap()] }
}

#[test] fn self_hold() {
    let mut r = Rig::new("LD R000\nOR MR000\nANB R001\nOUT MR000\n");
    r.set("R000", true); r.run(10); r.set("R000", false); r.run(10); assert!(r.on("MR000"));
    r.set("R001", true); r.run(10); assert!(!r.on("MR000"));
}
#[test] fn on_delay_timer() {
    let mut r = Rig::new("LD R0\nTMR T0 #5\n");
    r.set("R0", true); r.run(100); for _ in 0..4 { r.run(100); } assert!(!r.on("T0")); r.run(100); assert!(r.on("T0"));
    r.set("R0", false); r.run(1); assert!(!r.on("T0"));
}
#[test] fn blocks_and_branches() {
    let mut r = Rig::new("LD R0\nOR R1\nLD R2\nOR R3\nANL\nMPS\nAND R4\nOUT R500\nMPP\nCON\nOUT R501\n");
    for d in ["R1", "R3", "R4"] { r.set(d, true); } r.run(1); assert!(r.on("R500") && !r.on("R501"));
}
#[test] fn difu_is_one_scan() {
    let mut r = Rig::new("LD R0\nDIFU MR0\n");
    r.set("R0", true); r.run(1); assert!(r.on("MR0")); r.run(1); assert!(!r.on("MR0"));
}
#[test] fn keep_reset_wins() {
    let mut r = Rig::new("LD R0\nLD R1\nKEEP R500\n");
    r.set("R0", true); r.run(1); assert!(r.on("R500")); r.set("R1", true); r.run(1); assert!(!r.on("R500"));
}
#[test] fn counter_counts_edges() {
    let mut r = Rig::new("LD CR2002\nCNT C0 #2 R0\n");
    for _ in 0..2 { r.set("R0", true); r.run(1); r.run(1); r.set("R0", false); r.run(1); }
    assert!(r.on("C0"));
}
#[test] fn compare_and_mov() {
    let mut r = Rig::new("LD R0\nMOV #7 DM0\nLD>= DM0 #5\nOUT R500\n");
    r.run(1); assert!(!r.on("R500")); r.set("R0", true); r.run(1); assert!(r.on("R500"));
}
#[test] fn unknown_is_reported() { assert_eq!(Program::parse("LD R0\nFOO DM0\n").errors.len(), 1); }

#[test] fn finds_missing_interlock() {
    let p = Program::parse("LD R0\nOR MR0\nANB R2\nOUT MR0\nLD R1\nOR MR1\nANB R2\nOUT MR1\nLD MR0\nOUT R500\nLD MR1\nOUT R501\n");
    let rule = (p.find("R500").unwrap(), p.find("R501").unwrap());
    let r = explore(&p, &[rule], 1000);
    assert!(r.complete);
    let f = r.findings.iter().find(|f| f.kind == "both").expect("interlock");
    assert!(f.trace.len() <= 3);
}
#[test] fn finds_latch_without_reset() {
    let p = Program::parse("LD R0\nSET R500\n");
    assert!(explore(&p, &[], 100).findings.iter().any(|f| f.kind == "never_off"));
}
#[test] fn finds_dead_output() {
    let p = Program::parse("LD R0\nANB R0\nOUT R500\n");
    assert!(explore(&p, &[], 100).findings.iter().any(|f| f.kind == "never_on"));
}
