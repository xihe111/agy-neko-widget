using System;
using System.IO;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;

internal static class HookData
{
    internal static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 8388608 };
    internal static string Field(object obj, string key)
    {
        var fields = obj as IDictionary<string, object>;
        object value;
        return fields != null && fields.TryGetValue(key, out value) && value != null ? value.ToString() : "";
    }

    internal static Dictionary<string, object> Read()
    {
        using (var sr = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8))
            return Json.Deserialize<Dictionary<string, object>>(sr.ReadToEnd());
    }

    internal static void Post(string route, object payload)
    {
        string key = Environment.GetEnvironmentVariable("NEKO_AUTH_KEY") ?? "";
        if (key.Length == 0)
        {
            string keyPath = Environment.GetEnvironmentVariable("NEKO_AUTH_KEY_PATH");
            if (string.IsNullOrEmpty(keyPath))
            {
                keyPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "widget.key");
            }
            if (!File.Exists(keyPath)) return;
            key = File.ReadAllText(keyPath).Trim();
        }
        int port = 47891;
        string portEnv = Environment.GetEnvironmentVariable("NEKO_PORT");
        int parsedPort;
        if (!string.IsNullOrEmpty(portEnv) && int.TryParse(portEnv, out parsedPort) && parsedPort >= 1 && parsedPort <= 65535)
        {
            port = parsedPort;
        }
        byte[] data = Encoding.UTF8.GetBytes(Json.Serialize(payload));
        var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/" + route);
        req.Proxy = null;
        req.AllowAutoRedirect = false;
        req.Headers["X-Neko-Key"] = key;
        req.Method = "POST";
        req.ContentType = "application/json; charset=utf-8";
        req.Timeout = req.ReadWriteTimeout = 500;
        req.ContentLength = data.Length;
        using (var stream = req.GetRequestStream()) stream.Write(data, 0, data.Length);
        using (req.GetResponse()) {}
    }

    internal static string Id(Dictionary<string, object> data)
    {
        string id = Field(data, "conversationId");
        return id.Length > 0 ? id : Field(data, "conversation_id");
    }
}
