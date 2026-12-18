§MBEL:5.0

[CoreStack]
@TypeScript::5.8.2{primaryLanguage}
@NodeJs::>=22{.nvmrc;engines;shell default may be 18→`source ~/.nvm/nvm.sh && nvm use 22`}
@Nx::21.2.0{monorepo+build+tooling}
@Vitest::3.0.0{testing+coverage}

[BuildTools]
@Vite::6.0.0{fastBuild}
@ESBuild::0.19.2{bundler}
@SWC{fastTScompiler}

[KeyDeps]
@modelcontextprotocol/sdk→MCPprotocol{1.17.2installed vs1.29.0upstream;deprecated server.tool()API}⚠upgrade-target
@mongodb::REMOVED{06-drop-mongodb→v2.0.0shipped;fileStorageOnly;@cvm/mongodbPkg+allMongoDeps+MongoDBAdapterDeleted}
@zod→schemaValidation{©audit-correction::USED forMCPtoolInputs(mcp-server.ts:82-538);¬usedForEnvConfig(realGap§8)}
@TypeScriptCompilerAPI→parsingCVMsource
@types/pino→©audit-correction::USED(logger.ts require pino);but shipsAsRUNTIMEdep⚠move-to-devDeps

[DevSetup]
!prereqs::NodeJs22&npm&Git
?optional::ClaudeDesktop{MCPintegration}

[SetupCommands]
npm install
npx nx run-many --target=build --all
npx nx run-many --target=test --all

[Constraints]

[ModuleSystem]
!critical::moduleResolution"nodenext"
!rule::ALLimports→use.jsExtension
import{foo}from'./bar.js'{evenFor.tsFiles}
TS→resolves.js→actual.tsFiles

[LanguageConstraints]{read from parser+vm source 2026-12-18}
✓basicTypes+if/while/for/for-of/for-in/switch/ternary+arrays+objects{obj[key] computed OK}
✗userFunctions::only main() body compiled;call other than CC|fs.*|JSON.parse/stringify|Object.keys|console.log|method-table→compile error "Unsupported call expression"
✗classes+async/await+modules+try/catch+destructuring+spread
@methods::fixed table packages/parser/src/lib/compiler/expressions/method-table.ts{24;¬map/filter/forEach/Number()}
@vars::all global{STORE/LOAD by name;¬scope}
!divergesFromTS{until feature 10 lands}::&&/|| evaluate BOTH operands{x!==null&&x.k→runtime error};unhandled binary/unary operator compiled to nothing{??,in,bitwise,assignment inside expression,for(...;i=i+1)};var a=1,b=2→only first declarator
!divergesFromTS{stays}::JSON.parse(invalid)→null¬throw;fs.readFile(missing)→null;typeof→'array'|'null';runtime error right before CC→prompt "ERROR: … How should I proceed?"(vm.ts);array/object + string ¬content
@state::serialized to storage at every CC{vm-manager.ts;heap refs survive}

[RuntimeConstraints]
¬networkAccess{fromCVMprograms}
fileSystemAccess→sandboxed{workingDirOnly}
¬shellCommandExecution
memoryLimits{heapAllocations}

[PackageDeps]
parser→{¬internalDeps}
types→{¬internalDeps}
storage→types
vm→parser+types+storage
mcpServer→vm+parser
cvmServer→mcpServer

[ExternalDeps]
@production::minimal{MCPsdk}
@development::fullNxToolchain+TypeScript+Vitest

[NxCommands]
npx nx build <package>
npx nx test <package>
cd test/integration && npx tsx mcp-test-client.ts ../programs/test.ts
npx nx reset && npx nx run-many --target=build --all --skip-nx-cache

[MCPIntegration]
mcpServers.cvm{command:"npx",args:["cvm-server@latest"]}
env{CVM_STORAGE_TYPE:"file",CVM_DATA_DIR:".cvm"}

[TestingPatterns]
UnitTests→perPackage{Vitest}
IntegrationTests→crossPackage{packages/integration}
E2ETests→fullStack{test/integration}
CoverageTarget~%85+{corePackages}

[EnvVars]
CVM_STORAGE_TYPE=file
CVM_DATA_DIR=.cvm
CVM_LOG_LEVEL=debug|info|warn|error
CVM_LOG_FORMAT=pretty|json
NODE_ENV=development|production

[TSConfig]
strictMode✓+ES2022target+NodeNextModuleResolution+sourceMaps✓

[BuildConfig]
Vite{libraryBuilds}→outputsCJS+ESM+typeDefs+treeShaking✓

[NPMPublish]
npx nx release
| cd apps/cvm-server/dist && npm publish

[Secrets]
@gitcrypt::.00-secrets/{docs/git-encryption.md;docs/SECURITY.md};key only in user's password manager

[Workflow]
@set::plugin dev@ai-agent{~/.claude/plugins/cache/ai-agent/dev/<version>};¬submodule;settings j-settings.md

[SecuritySandboxing]
CVMprograms→restrictedEnv
¬accessToNodeGlobals
fileOps→limitedToSandbox{!BUG:file-system.ts:56 startsWith bypass⚠critical-prepublish}
resourceLimits→enforced

[InfrastructureIssues]
@nxCloudId::©audit-correction::DECLARED(nx.json:20)but noAccessToken→orphan⚠remove-or-add-token
@npmAudit::nexus proxy returns 400→supply-chain exposure unmeasured
@clutter::counter.ts+graph.html+tsconfig.tsbuildinfo{committed}⚠clean
@ci::✓.github/workflows{ci.yml PR main→production;release.yml push production→npm}
@lint::✓nx lint(eslint)+ast-grep(.ast-grep/_shared+shell,sgconfig.yml)+shellcheck(.shellcheckrc){j-settings.md ## Linting}
@configValidation::cast-without-zod despite zod available⚠enforce

[InputValidation]
AllMCPinputs→validatedWithZod
ProgramSource→validatedBeforeCompilation
CCresponses→sanitized

[Website]
@files::wwwroot/index.html{landing}+wwwroot/study.html{research}
@tech::pureHTML/CSS/JS+ChartJs4.4.4{CDN}+CSSCustomProperties{theming}
@storage::localStorage{cvm-theme+cvm-experienced}
@hosting::cvm.example4.ai{staticFiles}
