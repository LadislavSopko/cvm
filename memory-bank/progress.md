§MBEL:5.0

[STATUS]
@state::IDLE

[ACTIVE]
⚡release-3.1.0{2026-12-19;PR #15 main→production https://github.com/LadislavSopko/cvm/pull/15;CI running;merge by user→CD publishes 3.1.0 latest;then §release steps}

[COMPLETED]
>10-submit-wording✓{2026-12-18→closed2026-12-19;plan.md 8/8+81 scenarios;merged→main 6bc96d0;tests 1427+e2e 67/67 Node22;cvm-server 3.1.0 ready,release pending;tasks/10-submit-wording/}
>09-mcp-sdk-v2✓{2026-10-10→closed2026-10-11;plan.md 4/4;merged→main 64966fe;tests 1258+e2e 64/64 modern+64/64 legacy Node22;released cvm-server@3.0.0 2026-10-11 via CD;tasks/09-mcp-sdk-v2/}
>08-e2e-and-compiler-fixes✓{2026-10-09→closed2026-10-10;plan.md 4/4+plan-steps.md 3/3+remediation 17/17+CI/CD prep;merged→main bb3f741;tests 1239+e2e 64/64 Node22;released 2.1.1 via CD;tasks/08-e2e-and-compiler-fixes/}
>07-agent-loop-robustness✓{2026-10-09;plan.md 6/6+plan-rules.md 4/4;merged→main;cvm-server@2.1.0 built,npm publish by user;tasks/07-agent-loop-robustness/}
>06-drop-mongodb✓{2026-07-02→closed2026-10-09;5/5blocks TDDAB;merged→main;cvm-server@2.0.0;tasks/06-drop-mongodb/}
>05-cvm-plan-skills✓{merged→main;cvm-server@1.2.0released}
>x-audit✓{2026-07-02}
>x-audit✓{2026-10-09;tasks/audit-cvm-2026-10-09.md;remediated in 08}
