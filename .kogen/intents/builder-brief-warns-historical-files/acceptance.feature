Feature: builder-brief-warns-historical-files: the builder's brief warns against editing historical files

  This feature reads the first request of a scripted native Build, as the builder receives it.
  A local Go fixture composes the real brief against a scripted provider; no real model is called.
  The Intent of the scripted Build is the fixture project's own Intent, which the brief carries like any other.

  Scenario: The builder's opening brief for an Intent with slug `alpha` carries the historical-files warning
    Given builder-brief-warns-historical-files: the opening brief of a scripted Build is recorded
    Then builder-brief-warns-historical-files: the notice right after the shared test support notice says that files in another Intent's folder under ".kogen/intents" are never edited or deleted

  Scenario: The warning names the step-file rule for drivers
    Given builder-brief-warns-historical-files: the opening brief of a scripted Build is recorded
    Then builder-brief-warns-historical-files: the notice right after the shared test support notice says that step files and drivers in "features/steps" named after another Intent are never edited or deleted

  Scenario: The brief tells the builder how to add steps without touching a shared driver
    Given builder-brief-warns-historical-files: the opening brief of a scripted Build is recorded
    Then builder-brief-warns-historical-files: the notice right after the shared test support notice says that a new step file uses its own world key and not the shared fixture key

  Scenario: The warning leaves the Intent's own files open
    Given builder-brief-warns-historical-files: the opening brief of a scripted Build is recorded
    Then builder-brief-warns-historical-files: the notice right after the shared test support notice says that the Intent's own folder under ".kogen/intents" and newly added files remain editable
