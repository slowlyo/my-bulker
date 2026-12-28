package i18n

import (
	"regexp"
	"strings"

	"github.com/gofiber/fiber/v2"
)

// Lang 受支持的语言
type Lang string

const (
	ZH    Lang = "zh"
	ZH_TW Lang = "zh-TW"
	EN    Lang = "en"
	JA    Lang = "ja"
	KO    Lang = "ko"
	ES    Lang = "es"
	FR    Lang = "fr"
	DE    Lang = "de"
	RU    Lang = "ru"
	PT    Lang = "pt"
)

// languages 语言标签到语言的映射，语言包通过 init 注册
var languages = map[string]Lang{
	"zh": ZH, "zh-cn": ZH, "zh-hans": ZH,
	"zh-tw": ZH_TW, "zh-hk": ZH_TW, "zh-hant": ZH_TW,
	"en": EN,
	"ja": JA,
	"ko": KO,
	"es": ES,
	"fr": FR,
	"de": DE,
	"ru": RU,
	"pt": PT,
}

// Parse 从 Accept-Language 头解析语言，未支持的语言回退中文
func Parse(header string) Lang {
	header = strings.ToLower(strings.TrimSpace(header))
	if header == "" {
		return ZH
	}
	// 只看首选语言，避免 zh;q=0.9,en;q=0.8 这类权重列表误判
	first := strings.Split(header, ",")[0]
	first = strings.Split(first, ";")[0]
	if lang, ok := languages[first]; ok {
		return lang
	}
	// zh-TW / pt-BR 这类带地区后缀的标签按主语言匹配
	if base, _, found := strings.Cut(first, "-"); found {
		if lang, ok := languages[base]; ok {
			return lang
		}
	}
	return ZH
}

// LangOf 按请求确定响应语言：前端显式传入的 X-Lang 优先，其次浏览器 Accept-Language
func LangOf(c *fiber.Ctx) Lang {
	if value := c.Get("X-Lang"); value != "" {
		return Parse(value)
	}
	return Parse(c.Get("Accept-Language"))
}

type pattern struct {
	id string
	re *regexp.Regexp
}

// 带动态参数的文案无法用固定 key 命中，这里按正则匹配后用各语言模板替换
var patternSpecs = []pattern{
	{"instance_exists", regexp.MustCompile(`^实例 '(.+)' 已存在，已跳过$`)},
	{"instance_version_failed", regexp.MustCompile(`^获取实例 '(.+)' 版本失败$`)},
	{"instance_create_failed", regexp.MustCompile(`^创建实例 '(.+)' 失败$`)},
	{"result_table_delete_failed", regexp.MustCompile(`^删除结果表 (.+) 失败$`)},
	{"github_api_unavailable", regexp.MustCompile(`^GitHub API 暂不可用（状态码 (\d+)）$`)},
	{"statement_missing", regexp.MustCompile(`^(.+) 语句缺少 (.+)$`)},
	{"task_no_items", regexp.MustCompile(`^任务 #(\d+) 没有执行项，直接标记为完成。?$`)},
	{"instance_fallback_name", regexp.MustCompile(`^实例(\d+)$`)},
	{"db_connect_failed_host", regexp.MustCompile(`^连接数据库失败 \[(.+)\]$`)},
	{"db_sync_failed_host", regexp.MustCompile(`^同步数据库失败 \[(.+)\]$`)},
	{"tx_begin_failed_host", regexp.MustCompile(`^开始事务失败 \[(.+)\]$`)},
	{"tx_commit_failed_host", regexp.MustCompile(`^提交事务失败 \[(.+)\]$`)},
}

var (
	messagesByLang = map[Lang]map[string]string{}
	patternsByLang = map[Lang]map[string]string{}
)

// register 由各语言包 init 调用，登记词条与参数化模板
func register(lang Lang, messages map[string]string, patterns map[string]string) {
	messagesByLang[lang] = messages
	patternsByLang[lang] = patterns
}

// Message 按语言翻译后端返回的提示或错误文案；未收录时回退英文，再回退中文原文
func Message(lang Lang, text string) string {
	if lang == ZH || text == "" {
		return text
	}
	return translate(lang, text)
}

func translate(lang Lang, text string) string {
	if value, ok := lookupMessage(lang, text); ok {
		return value
	}
	for _, spec := range patternSpecs {
		if !spec.re.MatchString(text) {
			continue
		}
		if tmpl := lookupPattern(lang, spec.id); tmpl != "" {
			return spec.re.ReplaceAllString(text, tmpl)
		}
	}
	// 组合错误形如 "创建查询任务失败: SQL语句拆分失败: ..."，逐段翻译；
	// 前缀也可能是带参数的正则文案（如 "创建实例 'x' 失败: ..."），因此同样走 translate
	if idx := strings.Index(text, ": "); idx > 0 {
		prefix := translate(lang, text[:idx])
		if prefix != text[:idx] {
			return prefix + ": " + translate(lang, text[idx+2:])
		}
	}
	return text
}

func lookupMessage(lang Lang, text string) (string, bool) {
	if messages, ok := messagesByLang[lang]; ok {
		if value, found := messages[text]; found {
			return value, true
		}
	}
	if lang != EN {
		if messages, ok := messagesByLang[EN]; ok {
			if value, found := messages[text]; found {
				return value, true
			}
		}
	}
	return "", false
}

func lookupPattern(lang Lang, id string) string {
	if patterns, ok := patternsByLang[lang]; ok {
		if value, found := patterns[id]; found {
			return value
		}
	}
	if lang != EN {
		if patterns, ok := patternsByLang[EN]; ok {
			if value, found := patterns[id]; found {
				return value
			}
		}
	}
	return ""
}
