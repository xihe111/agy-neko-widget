using System;
using System.IO;

class NotifyStateHook
{
    static void Main()
    {
        try {
            var data = HookData.Read();
            string source = HookData.Field(data, "hookEventName");
            string conversationId = HookData.Id(data);
            string rootConversationId = HookData.Field(data, "rootConversationId");
            object tool;
            data.TryGetValue("toolCall", out tool);
            string name = HookData.Field(tool, "name").ToLowerInvariant();
            var fields = tool as System.Collections.Generic.IDictionary<string, object>;
            object args = null;
            if (fields != null) fields.TryGetValue("args", out args);
            bool asyncImage = name == "invoke_subagent" &&
                String.Equals(HookData.Field(args, "TypeName"), "image-generator", StringComparison.OrdinalIgnoreCase);
            string mode = "";
            if (source == "PreInvocation" || (source == "PostToolUse" && !asyncImage)) mode = "reading";
            if (source == "PreToolUse") {
                if (name == "ask_question") mode = "wait";
                else if (asyncImage || name.Contains("image") || name.Contains("draw") || name.Contains("banana")) mode = "drawing";
            }
            if (mode.Length > 0) {
                string project = mode == "wait" ? Path.GetFileName(HookData.Field(data, "cwd").TrimEnd('\\', '/')) : "";
                HookData.Post("state", new { mode, source, conversationId, rootConversationId, project,
                    waitType = mode == "wait" ? "question" : "" });
            }
        } catch (Exception) { /* Never block the host on a widget failure. */ }
        Console.WriteLine("{}");
    }
}
