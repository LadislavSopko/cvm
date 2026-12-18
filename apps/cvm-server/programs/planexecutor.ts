declare function CC(prompt: string): string;
declare var fs: { readFile(path: string): string | null; writeFile(path: string, content: string): boolean };
declare var console: { log(message: string): void };
interface UplanBlock { id: string; title: string; intro: string; red: string; redItems: string[]; redKeys: string[]; success: string; successItems: string[]; planRef: string; }
interface Uplan { type?: 'tddab' | 'step' | null; mission: string; sourceFile: string; sourceFiles?: string[]; blocks: UplanBlock[]; }

function main() {
  var raw = fs.readFile(".cvm/uplan.json");
  if (raw === null) {
    console.log("ERROR: Cannot read .cvm/uplan.json — run parsePlan first");
    return;
  }
  var data: Uplan = JSON.parse(raw);
  var mission = data.mission;
  var blocks = data.blocks;
  var itemsMissing = false;
  var ii = 0;
  while (ii < blocks.length) {
    if (blocks[ii].successItems === undefined || blocks[ii].redItems === undefined) {
      itemsMissing = true;
    }
    ii = ii + 1;
  }
  if (itemsMissing) {
    console.log("ERROR: .cvm/uplan.json has no items — run parsePlan again");
    return;
  }
  var sourceFile = data.sourceFile;
  var sourceFiles = data.sourceFiles;

  var endDone = "This task ends with one submitTask call whose result is the single word done. Text you write in the chat is not the result. ";
  var endJson = "This task ends with one submitTask call whose result is the completed JSON object. Text you write in the chat is not the result. ";
  var submitDone = " Submit ONLY one word: done.";
  var submitJson = " Do all checking in your tool calls. Submit ONLY the completed JSON as your submitTask result, never as a chat message.";
  var scopeFocused = " TEST SCOPE: run ONLY the tests you are writing or touching now (single test file or test-name filter), not the whole suite.";
  var scopeBlock = " TEST SCOPE: run the tests of the project(s)/package(s) this block touches, not the whole suite. Commands the success criteria name are run as written, the Regression line included; the scope rule applies to tests you choose yourself.";
  var toolsReminder = " Use Read, Edit, Write, Bash and code navigation tools (LSAI, vs-mcp, xmp4) for file operations, commands and code inspection.";

  var planType = data.type;
  if (planType === null || planType === undefined) {
    planType = "tddab";
  }
  console.log("=== PlanExecutor (" + planType + ") ===");
  if (sourceFiles) {
    console.log("Plan: " + sourceFiles.length + " files");
    var fi = 0;
    while (fi < sourceFiles.length) {
      console.log("  - " + sourceFiles[fi]);
      fi = fi + 1;
    }
  } else {
    console.log("Plan: " + sourceFile);
  }
  console.log("Blocks: " + blocks.length);

  var completedBlocks = [];

  var progressRaw = fs.readFile(".cvm/uplan-progress.json");
  var skipBlocks = [];
  if (progressRaw !== null) {
    skipBlocks = JSON.parse(progressRaw);
    console.log("Resuming: " + skipBlocks.length + " blocks already completed");
  }

  var missionCtx = "PROJECT CONTEXT: " + mission + " ";

  var blockIndex = 0;

  while (blockIndex < blocks.length) {
    var block = blocks[blockIndex];
    var blockNum = blockIndex + 1;
    var progress = blockNum + "/" + blocks.length;

    var shouldSkip = false;
    var si = 0;
    while (si < skipBlocks.length) {
      if (skipBlocks[si] === block.id) {
        shouldSkip = true;
      }
      si = si + 1;
    }
    if (shouldSkip) {
      console.log("SKIP block " + block.id + " (already completed)");
      completedBlocks.push(block.id);
      blockIndex = blockIndex + 1;
      continue;
    }

    console.log("");
    console.log("=== Block " + progress + ": " + block.id + " - " + block.title + " ===");

    var verifyKeys: string[] = [];
    var verifyList = "";
    var vi = 0;
    while (vi < block.successItems.length) {
      verifyKeys.push("c" + (vi + 1));
      verifyList = verifyList + " c" + (vi + 1) + ": " + block.successItems[vi];
      vi = vi + 1;
    }

    if (planType === "step") {

      CC(endDone + "EXECUTE [" + progress + "] step " + block.id + ": " + block.title + ". " +
        missionCtx + "CONTEXT: " + block.intro + " " +
        "ACTIONS TO PERFORM: " + block.red + " " +
        block.planRef + toolsReminder + scopeFocused + submitDone);

      console.log("EXECUTE done for " + block.id);

      var gateKeys: string[] = verifyKeys;
      var gateItems: string[] = block.successItems;
      var gateTemplate = "{";
      var gk = 0;
      while (gk < gateKeys.length) {
        if (gk > 0) {
          gateTemplate = gateTemplate + ", ";
        }
        gateTemplate = gateTemplate + "\"" + gateKeys[gk] + "\": null";
        gk = gk + 1;
      }
      gateTemplate = gateTemplate + "}";
      var gateAttempt = 0;
      var gateFix = 0;
      var gateProblem = "";
      var gatePassed = false;
      while (!gatePassed) {
        gateAttempt = gateAttempt + 1;
        var gateAnswer = CC(endJson + "VERIFY [" + progress + "] step " + block.id + ": " + block.title + " " + "(attempt " + gateAttempt + "). " +
          (gateProblem !== "" ? "Your previous answer was not accepted: " + gateProblem + ". " : "") +
          "For EACH criterion below, check it against the actual state: run the commands it names and read the code with code navigation tools. " +
          "A criterion you did not check because an earlier one failed is false. " +
          "SUCCESS CRITERIA:" + verifyList + " " +
          "Complete this JSON — set each value to true (the criterion holds) or false (it does not): " + gateTemplate + toolsReminder + scopeBlock + submitJson);
        var gateOpens: number[] = [];
        var gateCloses: number[] = [];
        var gc = 0;
        while (gc < gateAnswer.length) {
          if (gateAnswer.charAt(gc) === "{") {
            gateOpens.push(gc);
          } else if (gateAnswer.charAt(gc) === "}") {
            gateCloses.push(gc);
          }
          gc = gc + 1;
        }
        var gateCandidates: Record<string, unknown>[] = [];
        var gateFrom = 0;
        var go = 0;
        while (go < gateOpens.length) {
          if (gateOpens[go] >= gateFrom) {
            var gx = gateCloses.length - 1;
            var gateObject: Record<string, unknown> | null = null;
            while (gx >= 0 && gateObject === null && gateCloses[gx] > gateOpens[go]) {
              gateObject = JSON.parse(gateAnswer.substring(gateOpens[go], gateCloses[gx] + 1));
              if (gateObject === null) {
                gx = gx - 1;
              }
            }
            if (gateObject !== null) {
              gateFrom = gateCloses[gx] + 1;
              var gateHasKey = false;
              var gh = 0;
              while (gh < gateKeys.length) {
                if (gateObject[gateKeys[gh]] !== undefined) {
                  gateHasKey = true;
                }
                gh = gh + 1;
              }
              if (gateHasKey) {
                gateCandidates.push(gateObject);
              }
            }
          }
          go = go + 1;
        }
        var gateAnswers: Record<string, unknown>[] = [];
        var gq = 0;
        while (gq < gateCandidates.length) {
          var gateFilled = false;
          var gv = 0;
          while (gv < gateKeys.length) {
            var gateCandidateValue = gateCandidates[gq][gateKeys[gv]];
            if (gateCandidateValue !== undefined && gateCandidateValue !== null) {
              gateFilled = true;
            }
            gv = gv + 1;
          }
          if (gateFilled || gateCandidates.length === 1) {
            gateAnswers.push(gateCandidates[gq]);
          }
          gq = gq + 1;
        }
        var gateResult: Record<string, unknown> | null = null;
        gateProblem = "";
        var gateFailed: string[] = [];
        if (gateAnswers.length === 0) {
          gateProblem = "no JSON object with the keys of the template found in your answer";
        } else if (gateAnswers.length > 1) {
          gateProblem = "more than one JSON object with the keys of the template found in your answer: send exactly one";
        } else {
          gateResult = gateAnswers[0];
          var gi = 0;
          while (gi < gateKeys.length) {
            var gateValue = gateResult[gateKeys[gi]];
            if (gateValue !== true && gateValue !== false) {
              gateProblem = gateProblem + " " + gateKeys[gi];
            } else if (gateValue === false) {
              gateFailed.push(gateItems[gi]);
            }
            gi = gi + 1;
          }
          if (gateProblem !== "") {
            gateProblem = "these keys are missing or not true/false:" + gateProblem;
          }
        }
        if (gateProblem === "") {
          if (gateFailed.length === 0) {
            gatePassed = true;
          } else {
            gateFix = gateFix + 1;
            console.log("VERIFY failed for " + block.id + ", fix " + gateFix);
            CC(endDone + "FIX [" + progress + "] step " + block.id + " (verify fix " + gateFix + "). " +
              "These items failed: " + gateFailed.join(" | ") + ". " +
              "Apply Protocol D: quote exact error, isolate location, one hypothesis, one fix, verify. " +
              block.planRef + toolsReminder + scopeFocused + submitDone);
          }
        } else {
          console.log("VERIFY answer not accepted for " + block.id + ": " + gateProblem);
        }
      }
      console.log("VERIFY passed for " + block.id);

      CC(endDone + "UPDATE MEMORY BANK [" + progress + "] step " + block.id + ": " + block.title + ". " +
        "Update memory-bank/activeContext.md and memory-bank/progress.md with what was completed in this block." + toolsReminder + submitDone);

      CC(endDone + "COMMIT [" + progress + "] step " + block.id + ": " + block.title + ". " +
        "All criteria verified. " +
        "Git add and commit with message: chore: " + block.title + "." + submitDone);

    } else {

      CC(endDone + "RED PHASE [" + progress + "] block " + block.id + ": " + block.title + ". " +
        missionCtx + "CONTEXT: " + block.intro + " " +
        "Write ONLY the failing tests listed below. Do NOT implement any production code yet. " +
        "TESTS TO WRITE: " + block.red + " " +
        block.planRef + toolsReminder + scopeFocused + submitDone);

      console.log("RED done for " + block.id);

      CC(endDone + "GREEN PHASE [" + progress + "] block " + block.id + ": " + block.title + ". " +
        "Implement the minimum code to make all failing tests pass. " +
        "IMPORTANT: Read the plan file for implementation details and reference code: " + block.planRef + " " +
        "CONTEXT: " + block.intro + " " +
        toolsReminder + scopeFocused + submitDone);

      console.log("GREEN done for " + block.id);

      var gateKeys: string[] = block.redKeys;
      var gateItems: string[] = block.redItems;
      var gateTemplate = "{";
      var gk = 0;
      while (gk < gateKeys.length) {
        if (gk > 0) {
          gateTemplate = gateTemplate + ", ";
        }
        gateTemplate = gateTemplate + "\"" + gateKeys[gk] + "\": null";
        gk = gk + 1;
      }
      gateTemplate = gateTemplate + "}";
      var gateAttempt = 0;
      var gateFix = 0;
      var gateProblem = "";
      var gatePassed = false;
      while (!gatePassed) {
        gateAttempt = gateAttempt + 1;
        var gateAnswer = CC(endJson + "GREEN-GATE [" + progress + "] block " + block.id + " " + "(attempt " + gateAttempt + "). " +
          (gateProblem !== "" ? "Your previous answer was not accepted: " + gateProblem + ". " : "") +
          "For EACH test below: find it in the actual test file(s) and run it. " +
          "REQUIRED TESTS: " + block.red + " " +
          "Complete this JSON — set each value to true (the test exists and passes) or false (missing or failing): " + gateTemplate + toolsReminder + scopeFocused + submitJson);
        var gateOpens: number[] = [];
        var gateCloses: number[] = [];
        var gc = 0;
        while (gc < gateAnswer.length) {
          if (gateAnswer.charAt(gc) === "{") {
            gateOpens.push(gc);
          } else if (gateAnswer.charAt(gc) === "}") {
            gateCloses.push(gc);
          }
          gc = gc + 1;
        }
        var gateCandidates: Record<string, unknown>[] = [];
        var gateFrom = 0;
        var go = 0;
        while (go < gateOpens.length) {
          if (gateOpens[go] >= gateFrom) {
            var gx = gateCloses.length - 1;
            var gateObject: Record<string, unknown> | null = null;
            while (gx >= 0 && gateObject === null && gateCloses[gx] > gateOpens[go]) {
              gateObject = JSON.parse(gateAnswer.substring(gateOpens[go], gateCloses[gx] + 1));
              if (gateObject === null) {
                gx = gx - 1;
              }
            }
            if (gateObject !== null) {
              gateFrom = gateCloses[gx] + 1;
              var gateHasKey = false;
              var gh = 0;
              while (gh < gateKeys.length) {
                if (gateObject[gateKeys[gh]] !== undefined) {
                  gateHasKey = true;
                }
                gh = gh + 1;
              }
              if (gateHasKey) {
                gateCandidates.push(gateObject);
              }
            }
          }
          go = go + 1;
        }
        var gateAnswers: Record<string, unknown>[] = [];
        var gq = 0;
        while (gq < gateCandidates.length) {
          var gateFilled = false;
          var gv = 0;
          while (gv < gateKeys.length) {
            var gateCandidateValue = gateCandidates[gq][gateKeys[gv]];
            if (gateCandidateValue !== undefined && gateCandidateValue !== null) {
              gateFilled = true;
            }
            gv = gv + 1;
          }
          if (gateFilled || gateCandidates.length === 1) {
            gateAnswers.push(gateCandidates[gq]);
          }
          gq = gq + 1;
        }
        var gateResult: Record<string, unknown> | null = null;
        gateProblem = "";
        var gateFailed: string[] = [];
        if (gateAnswers.length === 0) {
          gateProblem = "no JSON object with the keys of the template found in your answer";
        } else if (gateAnswers.length > 1) {
          gateProblem = "more than one JSON object with the keys of the template found in your answer: send exactly one";
        } else {
          gateResult = gateAnswers[0];
          var gi = 0;
          while (gi < gateKeys.length) {
            var gateValue = gateResult[gateKeys[gi]];
            if (gateValue !== true && gateValue !== false) {
              gateProblem = gateProblem + " " + gateKeys[gi];
            } else if (gateValue === false) {
              gateFailed.push(gateItems[gi]);
            }
            gi = gi + 1;
          }
          if (gateProblem !== "") {
            gateProblem = "these keys are missing or not true/false:" + gateProblem;
          }
        }
        if (gateProblem === "") {
          if (gateFailed.length === 0) {
            gatePassed = true;
          } else {
            gateFix = gateFix + 1;
            console.log("GREEN-GATE failed for " + block.id + ", fix " + gateFix);
            CC(endDone + "FIX PHASE [" + progress + "] block " + block.id + " (green-gate fix " + gateFix + "). " +
              "These items failed: " + gateFailed.join(" | ") + ". " +
              "Apply Protocol D: quote exact error, isolate location, one hypothesis, one fix, verify. " +
              block.planRef + toolsReminder + scopeFocused + submitDone);
          }
        } else {
          console.log("GREEN-GATE answer not accepted for " + block.id + ": " + gateProblem);
        }
      }
      console.log("GREEN-GATE passed for " + block.id);

      var gateKeys: string[] = verifyKeys;
      var gateItems: string[] = block.successItems;
      var gateTemplate = "{";
      var gk = 0;
      while (gk < gateKeys.length) {
        if (gk > 0) {
          gateTemplate = gateTemplate + ", ";
        }
        gateTemplate = gateTemplate + "\"" + gateKeys[gk] + "\": null";
        gk = gk + 1;
      }
      gateTemplate = gateTemplate + "}";
      var gateAttempt = 0;
      var gateFix = 0;
      var gateProblem = "";
      var gatePassed = false;
      while (!gatePassed) {
        gateAttempt = gateAttempt + 1;
        var gateAnswer = CC(endJson + "VERIFY PHASE [" + progress + "] block " + block.id + ": " + block.title + " " + "(attempt " + gateAttempt + "). " +
          (gateProblem !== "" ? "Your previous answer was not accepted: " + gateProblem + ". " : "") +
          "For EACH criterion below, check it against the actual state: run the commands it names and read the code with code navigation tools. " +
          "A criterion you did not check because an earlier one failed is false. " +
          "SUCCESS CRITERIA:" + verifyList + " " +
          "Complete this JSON — set each value to true (the criterion holds) or false (it does not): " + gateTemplate + toolsReminder + scopeBlock + submitJson);
        var gateOpens: number[] = [];
        var gateCloses: number[] = [];
        var gc = 0;
        while (gc < gateAnswer.length) {
          if (gateAnswer.charAt(gc) === "{") {
            gateOpens.push(gc);
          } else if (gateAnswer.charAt(gc) === "}") {
            gateCloses.push(gc);
          }
          gc = gc + 1;
        }
        var gateCandidates: Record<string, unknown>[] = [];
        var gateFrom = 0;
        var go = 0;
        while (go < gateOpens.length) {
          if (gateOpens[go] >= gateFrom) {
            var gx = gateCloses.length - 1;
            var gateObject: Record<string, unknown> | null = null;
            while (gx >= 0 && gateObject === null && gateCloses[gx] > gateOpens[go]) {
              gateObject = JSON.parse(gateAnswer.substring(gateOpens[go], gateCloses[gx] + 1));
              if (gateObject === null) {
                gx = gx - 1;
              }
            }
            if (gateObject !== null) {
              gateFrom = gateCloses[gx] + 1;
              var gateHasKey = false;
              var gh = 0;
              while (gh < gateKeys.length) {
                if (gateObject[gateKeys[gh]] !== undefined) {
                  gateHasKey = true;
                }
                gh = gh + 1;
              }
              if (gateHasKey) {
                gateCandidates.push(gateObject);
              }
            }
          }
          go = go + 1;
        }
        var gateAnswers: Record<string, unknown>[] = [];
        var gq = 0;
        while (gq < gateCandidates.length) {
          var gateFilled = false;
          var gv = 0;
          while (gv < gateKeys.length) {
            var gateCandidateValue = gateCandidates[gq][gateKeys[gv]];
            if (gateCandidateValue !== undefined && gateCandidateValue !== null) {
              gateFilled = true;
            }
            gv = gv + 1;
          }
          if (gateFilled || gateCandidates.length === 1) {
            gateAnswers.push(gateCandidates[gq]);
          }
          gq = gq + 1;
        }
        var gateResult: Record<string, unknown> | null = null;
        gateProblem = "";
        var gateFailed: string[] = [];
        if (gateAnswers.length === 0) {
          gateProblem = "no JSON object with the keys of the template found in your answer";
        } else if (gateAnswers.length > 1) {
          gateProblem = "more than one JSON object with the keys of the template found in your answer: send exactly one";
        } else {
          gateResult = gateAnswers[0];
          var gi = 0;
          while (gi < gateKeys.length) {
            var gateValue = gateResult[gateKeys[gi]];
            if (gateValue !== true && gateValue !== false) {
              gateProblem = gateProblem + " " + gateKeys[gi];
            } else if (gateValue === false) {
              gateFailed.push(gateItems[gi]);
            }
            gi = gi + 1;
          }
          if (gateProblem !== "") {
            gateProblem = "these keys are missing or not true/false:" + gateProblem;
          }
        }
        if (gateProblem === "") {
          if (gateFailed.length === 0) {
            gatePassed = true;
          } else {
            gateFix = gateFix + 1;
            console.log("VERIFY failed for " + block.id + ", fix " + gateFix);
            CC(endDone + "FIX PHASE [" + progress + "] block " + block.id + " (verify fix " + gateFix + "). " +
              "These items failed: " + gateFailed.join(" | ") + ". " +
              "Apply Protocol D: quote exact error, isolate location, one hypothesis, one fix, verify. " +
              block.planRef + toolsReminder + scopeFocused + submitDone);
          }
        } else {
          console.log("VERIFY answer not accepted for " + block.id + ": " + gateProblem);
        }
      }
      console.log("VERIFY passed for " + block.id);

      CC(endDone + "UPDATE MEMORY BANK [" + progress + "] block " + block.id + ": " + block.title + ". " +
        "Update memory-bank/activeContext.md and memory-bank/progress.md with what was completed in this block." + toolsReminder + submitDone);

      CC(endDone + "COMMIT PHASE [" + progress + "] block " + block.id + ": " + block.title + ". " +
        "All tests pass and all criteria verified. " +
        "Git add and commit with message: feat: " + block.title + "." + submitDone);

    }

    completedBlocks.push(block.id);
    fs.writeFile(".cvm/uplan-progress.json", JSON.stringify(completedBlocks));
    console.log("Block " + block.id + " COMPLETED (" + completedBlocks.length + "/" + blocks.length + ")");

    blockIndex = blockIndex + 1;
  }

  console.log("");
  console.log("=== ALL " + completedBlocks.length + " BLOCKS COMPLETED ===");
  console.log("Completed: " + JSON.stringify(completedBlocks));

  CC(endDone + "FINAL REVIEW: All " + completedBlocks.length + " blocks are done. " + missionCtx +
    "Run once the final commands the PROJECT CONTEXT names under Commands; if it names none, run the full test suite. Fix what fails." + toolsReminder + submitDone);

  console.log("TDDAB execution complete.");
}
