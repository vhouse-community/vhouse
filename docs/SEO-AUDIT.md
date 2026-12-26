# vhouse SEO audit and release checklist

26 December 2026 · Production baseline and local changes against 0d516df

## What search should bring people to

A maker needs an audience for a launch, people willing to test the product and feedback that continues after launch week. A reader wants to discover useful products and understand how they were made. The lasting destinations are the project page, maker profile, article and tool detail. Use weekly votes for discovery and link back to these durable pages.

The most promising editorial opportunity is a real project write-up that answers a specific tool question. An author could explain which coding assistant worked from Iran, what it cost, what failed and how they tested it. Link to the corresponding tool and project. From the project, invite readers to try the beta or respond to a concrete feedback request. Date and source price and availability claims. Avoid generic summaries copied from vendors.

## Baseline

- The downloaded production XML contained 2,317 primary URLs, including 2,234 under tools and just two blog posts. A 30-URL HTML sample covered 26 default section URLs, both articles, English blog and Russian tools. All 26 default sections shared the same social title, 14 shared the same description including home, and 24 lacked HTML language alternates. Both blog bodies were present. Neither blog index sample included links to the posts in initial HTML. See the inventory below.

## Search intent to test

These are editorial hypotheses. Review non-brand queries in Search Console before ranking them by demand.

| Destination | English | Persian | Russian | Measure |
|---|---|---|---|---|
| Home and projects | launch an indie app, find beta testers | معرفی محصول، جذب تستر | запуск проекта, поиск бета-тестировщиков | Project views and feedback |
| Blog | how I built [project] with [tool] | تجربه ساخت [محصول] با [ابزار] | как создать [проект] с [инструментом] | Article to project clicks |
| Tools | AI coding assistants available in Iran | ابزار هوش مصنوعی برنامه‌نویسی در ایران | ИИ-помощники для программирования | Detail views and comparisons |
| Tool detail | [name] pricing, alternatives and Iran access | قیمت و جایگزین‌های [نام] | цены и аналоги [название] | Saves and outbound visits |
| Models and benchmarks | coding agent benchmarks, API prices | مقایسه مدل‌ها و قیمت API | сравнение моделей и цен API | Visits to sources and tools |

## Release checklist

Checked items describe local code or observations.

- [x] Give home, project discovery, community, builder, blog and tool sections descriptive titles and summaries. Use localized social metadata across public sections. Keep member text in its original language.
- [x] Render public blog cards and initial tool results with normal anchors in HTML. Preserve client search, filters and retry. Give unfiltered tool pages stable numbered URLs. Exclude free-text tool results from indexing.
- [x] Supply canonical and reciprocal Persian, English, Russian and x-default links. Use unprefixed Persian, /en and /ru. Add each language URL to XML, drop /help and /launches redirects, remove synthetic “today” dates and deduplicate tool records.
- [x] Narrow private path rules. The previous /tools/new and /blog/new prefixes also matched /tools/news and the published /blog/news-… slug.
- [x] Include a branded 1200 × 630 PNG for each public blog post and principal sections, plus article author URL, publisher and image in BlogPosting. Keep paid bodies, private drafts and session data out of public cards.
- [ ] After release, fetch robots.txt, sitemap.xml and sample pages anonymously from production. Check XML size and unique URL count, API failures, 5xx responses, redirect chains, canonical host and accidental noindex. Compare samples with and without JavaScript. Confirm suspended accounts, private routes and removed articles never expose private content.
- [ ] In URL Inspection, test both posts, /blog, /tools/news, /tools?page=2 and a representative tool in each language. Compare rendered text and selected canonical. Check Googlebot logs before diagnosing crawl delays. Review the old HTTP sitemap separately. No dashboard changes were made.
- [ ] Validate an article with [Rich Results Test](https://search.google.com/test/rich-results). Verify publication and modification dates, author, matching headline, image reachability and no script errors. Test actual shares in Telegram, LinkedIn and X with fresh URLs. Confirm the deployment includes fonts and logo.
- [ ] Review thin tool entries before adding more imported pages. Prioritize original examples, sourced pricing, access checks and related projects. Check empty directories, model/company/hardware detail discovery and stale entries. The sitemap still depends on API availability and has a 10,000-tool read cap. Split it before reaching that cap.
- [ ] Review translated page quality with native readers. Interface translation leaves member articles unchanged. Google may consolidate variants with identical main content. Only label editorial translations as such when full translated bodies exist.
- [ ] Inspect mobile LCP assets, long interactions and dead-click clusters by landing page. Check keyboard navigation, image dimensions, alt text and reduced motion. Review client-only project lists and secondary feeds for further server rendering.
- [ ] Compare 28 days before and after release by language, landing page, country and device. Track indexed canonical URLs, non-brand impressions and clicks, engaged organic sessions, article-to-project and tool-to-project transitions, tester replies and signups. Verify event collection and exclude internal traffic before reporting conversions.

## Production HTML inventory

Lengths count characters, not display widths. “Home” means the exact default homepage text. The redirect pages returned streaming HTML.

| Path | Original title | Description | Social title | Language links |
|---|---|---|---|---|
| / | vhouse &#124; بسازید. منتشر کنید. | Home | Home | 0 |
| /projects | پروژه‌ها &#124; vhouse | Home | Home | 0 |
| /launches | vhouse &#124; بسازید. منتشر کنید. | Home | Home | 0 |
| /community | انجمن &#124; vhouse | Home | Home | 0 |
| /builders | سازنده‌ها &#124; vhouse | Home | Home | 0 |
| /setups | ستاپ‌ها &#124; vhouse | 110 | Home | 0 |
| /tools/advisor | مشاور ابزار هوش مصنوعی &#124; vhouse | 128 | Home | 0 |
| /tools | ابزارها &#124; vhouse | 166 | Home | 0 |
| /tools/benchmarks | بنچمارک‌های کدنویسی &#124; vhouse | 88 | Home | 0 |
| /tools/leaderboard | رتبه‌بندی ابزارهای هوش مصنوعی &#124; vhouse | 73 | Home | 0 |
| /tools/models | مدل‌های هوش مصنوعی &#124; vhouse | 97 | Home | 0 |
| /tools/companies | شرکت‌های هوش مصنوعی &#124; vhouse | 79 | Home | 0 |
| /tools/skills | مهارت‌های ایجنت &#124; vhouse | 89 | Home | 0 |
| /tools/hardware | سخت‌افزار هوش مصنوعی &#124; vhouse | 92 | Home | 0 |
| /tools/news | اخبار هوش مصنوعی &#124; vhouse | 111 | Home | 0 |
| /blog | بلاگ &#124; vhouse | Home | Home | 0 |
| /peer-groups | گروه‌های همراهی &#124; vhouse | Home | Home | 0 |
| /ideas | ایده‌ها &#124; vhouse | Home | Home | 0 |
| /build-board | تابلوی ساخت &#124; vhouse | Home | Home | 0 |
| /starting-up | شروع کسب‌وکار &#124; vhouse | Home | Home | 0 |
| /podcast | پادکست &#124; vhouse | Home | Home | 0 |
| /help | vhouse &#124; بسازید. منتشر کنید. | Home | Home | 0 |
| /mcp | MCP &#124; vhouse | Home | Home | 0 |
| /docs | مستندات وی‌هاوس &#124; vhouse | 134 | Home | 3 |
| /mcp/docs | MCP · مستندات وی‌هاوس &#124; vhouse | 134 | Home | 3 |
| /plus | پلاس &#124; vhouse | Home | Home | 0 |
| /blog/blog-lhf7i8sk | عامل‌های هوش مصنوعی: یک وبلاگ کوتاه دوزبانه &#124; vhouse | 139 | عامل‌های هوش مصنوعی: یک وبلاگ کوتاه دوزبانه | 0 |
| /blog/news-8e918c54cd390e192a9a9eb2 | چطور از میان موج مدل‌های هوش مصنوعی، گزینهٔ درست را پیدا کنیم &#124; vhouse | 170 | چطور از میان موج مدل‌های هوش مصنوعی، گزینهٔ درست را پیدا کنیم | 0 |
| /en/blog | Blog &#124; vhouse | 70 | vhouse &#124; Build it. Ship it. | 0 |
| /ru/tools | Инструменты &#124; vhouse | 144 | vhouse &#124; Создавайте. Выпускайте. | 0 |

Google references include [localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions), [pagination](https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading), [article markup](https://developers.google.com/search/docs/appearance/structured-data/article) and [title links](https://developers.google.com/search/docs/appearance/title-link).

## Local verification

The Next.js production build and all 56 web unit tests passed. The local API used fictional records in a disposable SQLite database.

- All nine directory and crawl tests passed against the final production build. With JavaScript disabled, Chromium displayed the blog index, a Persian article, the tools directory, page two, an approved tool, news and the AI collection in each locale. Article bodies retained their original language. The tests checked visible links, language and direction, canonical URLs, reciprocal language links, sitemap entries, indexability and 1200 × 630 PNG previews.
- A separate HTTP check with a Googlebot user agent passed on 39 populated URLs across the three locales. It checked the response HTML, main headings, robots rules, descriptions, social image tags, canonical URLs, hreflang and sitemap inclusion. The empty AI collection correctly returned noindex and disappeared from the sitemap. The comparison utility is accessible and excluded from the sitemap. Selected comparisons require JavaScript.
- All 13 previously unresolved browser cases passed in the full Chromium run. Of 132 tests, 130 passed on the first attempt, one mobile menu case passed on retry and one reading buddy test matched the seasonal snow canvas as well as the smoke canvas. After fixing the drawer reopen race and identifying the smoke canvas explicitly, the drawer case passed three consecutive times and all three reading buddy cases passed. All 30 separate review tests passed across earlier runs.
- The API, web and admin builds passed. Of 155 API tests, 154 passed on the first run. The push retry test used a time offset shorter than the setup work on this machine. All three tests in that file passed after isolating its retry clock. Production push delivery and authentication logic are unchanged.

After deployment, inspect representative URLs in Search Console and resubmit the sitemap. Local HTTP and browser checks cannot confirm Google's indexing decisions or live social preview caches.
