Feature: The text returned to the builder after a red pass reminds it to keep unrequested behaviour
  This feature runs scripted native Builds of the real kogen-build program on a temporary
  fixture project whose Intent adds --loud behind its entry point greet.js. A scripted local
  provider answers for the builder and the reviewer. The feedback of each red whole-Intent
  verification pass, followed by the finish reminder, is the output of the builder's finish call
  of that pass.

  Scenario: A native Build whose first verification pass is red returns feedback that ends with the extended reminder
    Given finish-reminder-keeps-unrequested-behaviour: a scripted native Build "one-red" has landed after returning its red passes
    Then finish-reminder-keeps-unrequested-behaviour: the feedback of red pass 1 ends with one reminder block that holds the words "diagnostics", "error paths" and "base version"

  Scenario: A Build that goes red twice gets the reminder on each returned pass without it piling up
    Given finish-reminder-keeps-unrequested-behaviour: a scripted native Build "two-red" has landed after returning its red passes
    Then finish-reminder-keeps-unrequested-behaviour: the feedback of red pass 1 ends with one reminder block that holds the words "diagnostics", "error paths" and "base version"
    Then finish-reminder-keeps-unrequested-behaviour: the feedback of red pass 2 ends with one reminder block that holds the words "diagnostics", "error paths" and "base version"

  Scenario: The reminder text mentions a rewritten path being compared with the base version, so the builder is told to check rather than only to remember
    Given finish-reminder-keeps-unrequested-behaviour: a scripted native Build "one-red" has landed after returning its red passes
    Then finish-reminder-keeps-unrequested-behaviour: the reminder block of red pass 1 has one sentence with the words "compare", "rewritten" and "base version"
