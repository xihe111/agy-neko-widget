using System;
using System.Text.RegularExpressions;

class NotifyDoneHook
{
    static void Main()
    {
        try {
            var data = HookData.Read();
            if (!String.Equals(HookData.Field(data, "fullyIdle"), "false", StringComparison.OrdinalIgnoreCase)) {
                string conversationId = HookData.Id(data);
                string rootConversationId = HookData.Field(data, "rootConversationId");
                string reason = "";
                foreach (var field in new[] { "terminationReason", "stop_reason", "reason", "status" }) {
                    reason = HookData.Field(data, field);
                    if (reason.Length > 0) break;
                }
                string error = HookData.Field(data, "error");
                if ((error.Length > 0 && !String.Equals(error, "false", StringComparison.OrdinalIgnoreCase)) ||
                    Regex.IsMatch(reason, @"^(USER_CANCELLED|USER_CANCELED|CANCELLED|CANCELED|ERROR|ABORTED|MAX_INVOCATIONS|MAX_TOKEN_BUDGET_EXCEEDED|MAX_FORCED_INVOCATIONS)$", RegexOptions.IgnoreCase)) {
                    HookData.Post("state", new { mode = "idle", source = "StopSkip", conversationId, rootConversationId });
                } else {
                    HookData.Post("notify", new { reason = reason.Length > 0 ? reason : "NO_TOOL_CALL", conversationId, rootConversationId });
                }
            }
        } catch (Exception) { /* The widget is optional. */ }
        Console.WriteLine("{\"decision\":\"allow\"}");
    }
}
