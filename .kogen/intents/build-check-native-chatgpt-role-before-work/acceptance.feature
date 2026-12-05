Feature: Refresh native Build sign-ins before work
  This feature uses a temporary HOME and local OAuth and model endpoint fixtures only.

  Scenario: Refused refresh stops early
    When build-check-native-chatgpt-role-before-work: I run native Build with the "refused" credential fixture
    Then build-check-native-chatgpt-role-before-work: the refused refresh stops Build before the baseline and model traffic:
      """
      {"baseline":"","traffic":[{"refresh":true,"after_baseline":false}],"rotated":false,"refusal":{"exit":4,"category":"provider","kind":"login","role":"Review","detail":"the ChatGPT sign-in was rejected; run kogen provider login chatgpt"}}
      """

  Scenario: Accepted refresh proceeds
    When build-check-native-chatgpt-role-before-work: I run native Build with the "accepted" credential fixture
    Then build-check-native-chatgpt-role-before-work: the accepted refresh saves the sign-in and Build reaches the baseline:
      """
      {"baseline":"baseline\n","traffic":[{"refresh":true,"after_baseline":false}],"rotated":true}
      """

  Scenario: Fresh credential needs no request
    When build-check-native-chatgpt-role-before-work: I run native Build with the "fresh" credential fixture
    Then build-check-native-chatgpt-role-before-work: the fresh sign-in reaches the baseline without token or model requests:
      """
      {"baseline":"baseline\n","traffic":[],"rotated":false}
      """
    When build-check-native-chatgpt-role-before-work: I run native Build with the "near-expiry-build" credential fixture
    Then build-check-native-chatgpt-role-before-work: unlike the fresh sign-in, the near-expiry Build sign-in refreshes before the baseline:
      """
      {"baseline":"baseline\n","traffic":[{"refresh":true,"after_baseline":false}],"rotated":true}
      """

  Scenario: Offline prerequisite still runs first
    An expired Build sign-in can be refreshed, but Review has no saved sign-in.
    When build-check-native-chatgpt-role-before-work: I run native Build with the "missing-review" credential fixture
    Then build-check-native-chatgpt-role-before-work: the missing Review sign-in stops Build offline before any refresh:
      """
      {"baseline":"","traffic":[],"rotated":false,"refusal":{"exit":4,"category":"provider","kind":"login","detail":"kogen provider login anthropic"}}
      """
