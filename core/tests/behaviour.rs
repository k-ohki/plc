use kvcore::{explore::explore, machine::{Program, State}};

struct Rig(Program, State);
impl Rig {
    fn new(src: &str) -> Rig { let p = Program::parse(src); assert!(p.errors.is_empty(), "{:?}", p.errors); let s = State::new(&p); Rig(p, s) }
    fn set(&mut self, d: &str, v: bool) { let i = self.0.find(d).unwrap(); self.1.bits[i] = v; }
    fn run(&mut self, dt: u64) { self.1.scan(&self.0, dt); }
    fn pulse(&mut self, d: &str) { self.set(d, true); self.run(1); self.run(1); self.set(d, false); self.run(1); }
    fn on(&self, d: &str) -> bool { self.1.bits[self.0.find(d).unwrap()] }
    fn word(&self, d: &str) -> i64 { self.1.words[self.0.find(d).unwrap()] }
}

#[test] fn self_hold() {
    let mut r = Rig::new("LD X0\nOR M0\nANI X1\nOUT M0\n");
    r.set("X0", true); r.run(10); r.set("X0", false); r.run(10); assert!(r.on("M0"));
    r.set("X1", true); r.run(10); assert!(!r.on("M0"));
}
#[test] fn timer_counts_up() {
    let mut r = Rig::new("LD X0\nOUT T0 K5\n");
    r.set("X0", true); for _ in 0..5 { r.run(100); } assert!(!r.on("T0")); assert_eq!(r.word("T0"), 4);
    r.run(100); assert!(r.on("T0")); assert_eq!(r.word("T0"), 5);
    r.set("X0", false); r.run(1); assert!(!r.on("T0")); assert_eq!(r.word("T0"), 0);
}
#[test] fn high_speed_timer_is_10ms() {
    let mut r = Rig::new("LD X0\nOUTH T0 K5\n");
    r.set("X0", true); r.run(10); for _ in 0..5 { r.run(10); } assert!(r.on("T0"));
}
#[test] fn retentive_timer_keeps_value_until_rst() {
    let mut r = Rig::new("LD X0\nOUT ST0 K3\nLD X1\nRST ST0\n");
    r.set("X0", true); r.run(100); r.run(200); r.set("X0", false); r.run(100); assert_eq!(r.word("ST0"), 2);
    r.set("X0", true); r.run(100); r.run(100); assert!(r.on("ST0"));
    r.set("X0", false); r.run(1); assert!(r.on("ST0"));
    r.set("X1", true); r.run(1); assert!(!r.on("ST0"));
}
#[test] fn counter_holds_until_rst() {
    let mut r = Rig::new("LD X0\nOUT C0 K2\nLD X1\nRST C0\n");
    r.pulse("X0"); assert_eq!(r.word("C0"), 1); r.pulse("X0"); assert!(r.on("C0")); r.pulse("X0"); assert_eq!(r.word("C0"), 2);
    r.pulse("X1"); assert!(!r.on("C0")); assert_eq!(r.word("C0"), 0);
}
#[test] fn blocks_and_branches() {
    let mut r = Rig::new("LD X0\nOR X1\nLD X2\nOR X3\nANB\nMPS\nAND X4\nOUT Y0\nMPP\nINV\nOUT Y1\n");
    for d in ["X1", "X3", "X4"] { r.set(d, true); } r.run(1); assert!(r.on("Y0") && !r.on("Y1"));
}
#[test] fn pls_is_one_scan() {
    let mut r = Rig::new("LD X0\nPLS M0\n");
    r.set("X0", true); r.run(1); assert!(r.on("M0")); r.run(1); assert!(!r.on("M0"));
}
#[test] fn arithmetic_is_16bit() {
    let mut r = Rig::new("LD SM400\nMOV K32767 D0\nLDP X0\nINC D0\nLD SM400\nDIV K17 K5 D10\nMOV D11 D20\nADD D10 K4 D2\n");
    r.run(1); r.pulse("X0"); assert_eq!(r.word("D0"), 32767); // 毎スキャンMOVで戻る
    assert_eq!((r.word("D10"), r.word("D11"), r.word("D2")), (3, 2, 7));
    let mut r = Rig::new("LD X0\nINCP D0\nLD X1\nMOV K32767 D0\n");
    r.pulse("X1"); r.pulse("X0"); assert_eq!(r.word("D0"), -32768);
}
#[test] fn compare_reads_timer_value() {
    let mut r = Rig::new("LD X0\nOUT T0 K50\nLD>= T0 K2\nOUT Y0\n");
    r.set("X0", true); r.run(100); assert!(!r.on("Y0")); r.run(200); assert!(r.on("Y0"));
}
#[test] fn alt_and_zrst() {
    let mut r = Rig::new("LD X0\nALTP M0\nLD X1\nZRST M0 M3\n");
    r.pulse("X0"); assert!(r.on("M0")); r.pulse("X0"); assert!(!r.on("M0"));
    r.pulse("X0"); r.pulse("X1"); assert!(!r.on("M0"));
}
#[test] fn master_control_cuts_power() {
    let mut r = Rig::new("LD X0\nMC N0 M100\nLD X1\nOUT Y0\nLD X1\nSET Y1\nMCR N0\nLD X1\nOUT Y2\n");
    r.set("X1", true); r.run(1); assert!(!r.on("Y0") && !r.on("Y1") && r.on("Y2"));
    r.set("X0", true); r.run(1); assert!(r.on("Y0") && r.on("Y1"));
    r.set("X0", false); r.run(1); assert!(!r.on("Y0") && r.on("Y1"));
}
#[test] fn rejects_wrong_devices() {
    for bad in ["LD X8", "OUT X0", "OUT R500", "LD D0", "OUT T0", "FOO D0", "LDB X0", "OUT MR000"] {
        assert_eq!(Program::parse(&format!("LD X0\n{bad}\n")).errors.len(), 1, "{bad}");
    }
}
#[test] fn finds_missing_interlock() {
    let p = Program::parse("LD X0\nOR M0\nANI X2\nOUT M0\nLD X1\nOR M1\nANI X2\nOUT M1\nLD M0\nOUT Y0\nLD M1\nOUT Y1\n");
    let rule = (p.find("Y0").unwrap(), p.find("Y1").unwrap());
    let r = explore(&p, &[rule], 1000);
    assert!(r.complete);
    let f = r.findings.iter().find(|f| f.kind == "both").expect("interlock");
    assert!(f.trace.len() <= 3);
}
#[test] fn finds_latch_without_reset() {
    let p = Program::parse("LD X0\nSET Y0\n");
    assert!(explore(&p, &[], 100).findings.iter().any(|f| f.kind == "never_off"));
}
#[test] fn finds_dead_output() {
    let p = Program::parse("LD X0\nANI X0\nOUT Y0\n");
    assert!(explore(&p, &[], 100).findings.iter().any(|f| f.kind == "never_on"));
}
