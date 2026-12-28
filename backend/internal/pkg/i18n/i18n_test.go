package i18n

import "testing"

// TestParseLanguage 验证显式语言、带地区后缀与权重列表的解析。
func TestParseLanguage(t *testing.T) {
	tests := []struct {
		header string
		want   Lang
	}{
		{header: "", want: ZH},
		{header: "zh-CN,zh;q=0.9", want: ZH},
		{header: "zh-TW,zh;q=0.8", want: ZH_TW},
		{header: "en-US,en;q=0.9", want: EN},
		{header: "pt-BR", want: PT},
		{header: "fr;q=0.7,en;q=0.9", want: FR},
		{header: "unknown", want: ZH},
	}

	for _, test := range tests {
		if got := Parse(test.header); got != test.want {
			t.Fatalf("Parse(%q)=%s, want %s", test.header, got, test.want)
		}
	}
}

// TestMessageTranslation 验证固定词条、参数化模板与缺失词条回退。
func TestMessageTranslation(t *testing.T) {
	if got := Message(ZH, "SQL 不能为空"); got != "SQL 不能为空" {
		t.Fatalf("chinese message should stay unchanged: %q", got)
	}
	if got := Message(EN, "SQL 不能为空"); got != "SQL cannot be empty" {
		t.Fatalf("unexpected english message: %q", got)
	}
	if got := Message(JA, "GitHub 暂无可用版本"); got == "GitHub 暂无可用版本" || got == "" {
		t.Fatalf("expected japanese translation, got %q", got)
	}
	if got := Message(EN, "实例 'db1' 已存在，已跳过"); got != "Instance 'db1' already exists, skipped" {
		t.Fatalf("unexpected pattern translation: %q", got)
	}
	if got := Message(EN, "未收录的提示"); got != "未收录的提示" {
		t.Fatalf("unknown message should fall back to source text: %q", got)
	}
}
