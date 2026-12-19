§MBEL:5.0

[STATUS]
@state::CLOSE{/dev:j-close 2026-12-19;cvm-server 3.1.0 on branch(package.json+CHANGELOG+repo-config.spec);acceptance run on ~/open-code-test(distro Ai) with tgz 3.1.0-local.1 via claude mcp local scope→user:"sembra che va bene"}
@feature::10-submit-wording
@branch::feature/10-submit-wording{pushed}
@plan::tasks/10-submit-wording/plan.md{tddab;8 blocks;parsePlan valid;.cvm/uplan.json=this plan,previous→uplan.json.bak}
@issue::#14{planexecutor prompts ask written text→models end turn ¬submitTask}
@notes::tasks/10-submit-wording/notes.md{Requirements 13 items confirmed;Analysis;Inventory;Code Organization approved}
@lastClosed::09-mcp-sdk-v2{j-close 2026-10-11;merged→main 64966fe;pushed;history.md §2026-10-11}

[FEATURE10]
©User>decided::
- gates in JSON←"models cheated on a one-word verdict;a JSON per item forces real checks"
- CROSS-CHECK→GREEN-GATE{closes GREEN;before VERIFY};RE-VERIFY gone;program computes verdict;¬passed/failed
- VERIFY keys c1..cN←successItems{parser already splits `- [ ]` lines;parsePlan was joining them}
- 3 compiler fixes in{unsupported operator→compile error;all var declarators;&&/|| short-circuit}
- verification layers::TS type-check{uplan typed in program}→scenarios in real VM{¬Node run;dropped 2026-12-18 in 2nd review}→automated MCP run in run-all-tests.sh{user:"tests our VM"}→real run by Claude on a real plan(cvm-dbg)+user's plan 07 on local model
@blocks::01 unsupported-operators|02 all-declarators|03 short-circuit|04 uplan-builder|05 program-test-harness|06 planexecutor-gates|07 prompt-wording|08 mcp-run
@order::06←03+04+05;07←06;08←05+06+07
!gateRedToday::none{shellcheck×4 removed by block 08;ast-grep TODO×5 removed by block 01}
>block01✓::binary-expression.ts=BINARY_OPCODES table+refuse before operands(assignment msg|Unsupported operator: <tok>);unary: ++/-- on non-identifier→"++ and -- need a variable",other prefix→Unsupported operator
>afterPlan✓{2026-12-19,user asked}::testing/plan-scenarios.ts=81 scenarios(per gate:accepted shapes,unreadable answers→re-ask,false→FIX naming items,limitless;skipped tests;skipped verification;sample-plan 3 blocks)+checkScenario;run in VM(planexecutor.spec -t scenarios)+via MCP(mcp-test-client --scenario=<name>|all;bash test/programs/run-plan-scenarios.sh;run-all-tests entry);docs test/programs/tddab/README.md;planexecutor gate extraction rewritten{scan { } positions,top-level objects with a gate key,echoed all-null template dropped,0→"no JSON object with the keys",>1→"more than one…send exactly one"};proven:old executor fails 9/81 via MCP;programs/tsconfig.json for editor(lib ES2022,types [])
>block08✓::mcp-test-client --plan=<plan.md>{rm .cvm/uplan-progress.json→parsePlan→loadFile @planexecutor→getTask loop answered by createPlanCC();planError|taskError→exit 1};e2e-outcome ClientArgs.planPath+programPath optional;run-all-tests.sh section 12-planexecutor(sample-plan+sample-step-plan);shellcheck 0(basename/dirname --);client any→firstText;e2e 66/66
>block07✓::every planexecutor prompt=endDone|endJson opening("This task ends with one submitTask call whose result is…")+header+body+submitDone|submitJson;missionCtx after header in RED/EXECUTE and in FINAL REVIEW;FINAL REVIEW runs the mission's final commands(full suite if none),¬report;scopeBlock says criteria commands run as written(Regression incl.)
>block06✓::planexecutor.ts flow RED→GREEN→GREEN-GATE→VERIFY→MB→COMMIT|EXECUTE→VERIFY→MB→COMMIT;gate loop inline ×3(generated identical;keys redKeys|c1..cN;invalid→re-ask with reason "Your previous answer was not accepted";false→FIX naming failed items;headers "(attempt k)","(green-gate fix k)","(verify fix k)");block without successItems/redItems→ERROR+return;submitTest gone;planexecutor.spec rewritten on runInVm+createPlanCC;tddab-e2e runs sample plans via runInVm;PLAN_FORMAT+README+skills/cvm-plan-execute describe new cycle
>block05✓::packages/mcp-server/src/lib/testing/{plan-cc.ts=phaseOf+templateOf+createPlanCC(override);plan-run.ts=runInVm(source,cc,files?)→{prompts,output,files}(real VMManager+FileStorageAdapter in mkdtemp,in-memory FileSystemService,500-prompt limit)+typeCheckProgram(path)("line N: msg",strict,lib es2022,types [])};planexecutor.ts head typed{fs/console declared,UplanBlock+Uplan interfaces,data: Uplan},strict-clean
>block04✓::packages/mcp-server/src/lib/uplan.ts=buildUplan(mission,sourceFile,{block,refFile}[],sourceFiles?)+toUplanBlock+toRedKey+findDuplicateRedKey+deducePlanType{exported from index.ts};blocks gain redItems+successItems;multi-file blocks no longer carry isAction(executor reads data.type)
>block03✓::&&/|| short-circuit{<a> STORE tmp LOAD tmp JUMP_IF_FALSE|TRUE L1 <b> JUMP L2 L1:LOAD tmp L2:};AND/OR opcodes+handlers kept for stored bytecode;e2e 64/64
>block02✓::variable-statement.ts loops every declarator{as for-statement.ts}
!lint::repo has ~150 eslint warnings(no-explicit-any,pre-existing,¬declared in mission);touched files kept at 0
>statusline::ai-agent statusline.py reads v1 log lines→wrong phase with 3.1.0;spec tasks/10-submit-wording/statusline-spec.md→issue LadislavSopko/ai-agent#41{V2 detected by successItems in uplan.json}
>nx::Nx Console prompt blocked every nx command(no TTY)→user chose no auto-install 2026-12-19(preference in home)
?out::plugin-move fixes{user mentioned,¬specified};release of new cvm-server;runtime-error-before-CC→prompt(vm.ts)

[SETUP2026-12-18]
✓.ai-agent submodule removed→plugin dev@ai-agent 2.32.16{commit 6976d36}
✓git-crypt+.00-secrets/{de14d5e};!user must save git-crypt.key in password manager then shred it{file ignored,in repo root}
✓j-settings.md rewritten{8f10f58;@set-version 2.32.16;gate=nx typecheck+lint,shellcheck,ast-grep _shared+shell;tests nx+vitest --bail=1}
✓CLAUDE.md::THE USER block{programmer;Italian}+MB autoload imports
!main::3 setup commits local only{¬pushed to origin/main;they are on origin via the feature branch}

[RELEASED]
✓cvm-server@3.0.0::2026-10-11 via PR #13 main→production→CI verify green(Actions v7,e2e 64/64)→user merge→CD release.yml(OIDC,provenance,sigstore logIndex 3204776013)→npm latest=3.0.0{deps @modelcontextprotocol/server ^2.3.1,zod ^4.2.0;engines node>=22}
  ↳verified::cvm MCP(npx cvm-server@latest via Nexus)=3.0.0(server_info,load/start/getTask/submitTask,2-step delete);cvm-dbg(local dist)=3.0.0;Claude Code negotiates 2025 era
  ↳npm takes ~3-4 min after publish before the version is visible(registry+CDN)

[OPEN]
?npm::"Require 2FA and disallow tokens" now possible(CD publish proven)
?changelog::2.1.1 entry lacks feature-08 remediation items(Node22 engine,sandbox default cwd,instruction budget,registerTool,eslint)→offer a note
?nvm::user may run `nvm alias default 22`(shell default still Node 18.20.8;run gates with `source ~/.nvm/nvm.sh && nvm use 22`)

[CICD]
@flow::PR main→production runs ci.yml(verify,only head=main of this repo);user merges by hand;push production→release.yml build+npm publish --provenance(OIDC Trusted Publishing,no token;skips existing version;'-'→next)
@checklist::tasks/08-e2e-and-compiler-fixes/cicd-setup.md
@e2e::CVM_E2E_PROTOCOL=legacy forces 2025 handshake(default auto→2026-07-28)

[LESSONS]
§release::after CD publish:1)wait until npmjs shows the version(npm view cvm-server dist-tags --registry https://registry.npmjs.org) 2)ONLY THEN Invalidate cache Nexus npm-proxy+npm-group(earlier→Nexus caches a 404) 3)rm ~/.npm/_npx/<dir with cvm-server> 4)/mcp→cvm→Reconnect
§nexus::~/.npmrc registry=nexus.0ics.ai npm-group;user decision 2026-10-11:keep Nexus default cache ages(release every ~3 months)→invalidate by hand
§disttag::next=2.1.0 left as is(user 2026-10-11);all installs use latest;CD moves next on the first pre-release('-' version)
§node18::cvm-server 3.0.0 runs on Node 18 too(only EBADENGINE warnings) but declares >=22
§typecheck::always --skip-nx-cache(cache once hid a failing typecheck)
§lsai::2026-12-18 only a JavaScript workspace was open→TS symbols SymbolNotFound{open TS workspace first};warm defining file(lsai_outline)before name lookups;@cvm/types logger is a Proxy(not spyable);reopen TS workspace after Claude restart
§build::types/app vite externals must include pino/fs/path,else pino browser build logs to STDOUT(breaks MCP stdio)
§process::never pkill -f with broad patterns(killed cvm-dbg)
§sdkv2::zod 3 with SDK v2 compiles but fails at first tools/list;serveStdio may call the factory more than once per connection and starts the transport without awaiting it

[NEXT]
?feature::toolchain majors(TS 7,Nx 23,Vitest 5,Vite 8,pino 10)
?audit-followups::config-zod,realpathSandbox,158 lint warnings(no-explicit-any)
