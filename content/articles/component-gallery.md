---
title: "Article components"
description: "Every component an article can use, rendered by the live templates, with the markdown that makes it. Sample content only."
summary: "Every piece an article can be built from, drawn by the same templates the live articles use. The words and numbers below are samples, not facts."
date: 2026-12-10
slug: component-gallery
draft: true
cta_top: compare-row
cta_text: "Sample trial band text: one sentence that says why the reader would try the product at this point in the story."
---

This page is for building articles, not for readers. Each section shows one component as it renders, then the markdown that makes it. All names, figures and sources here are made up.

## In brief tiles

Use for the three to five numbers a reader should leave with. The bold lead becomes the figure.

1. **3 of 5** sample tools offer a free start.
2. **$0 to $99** a month is the sample price range.
3. **14 days** is the longest sample trial.
4. **2 of 5** sample tools name a note format for this field.
{.brief-tiles}

```markdown
1. **3 of 5** sample tools offer a free start.
2. **$0 to $99** a month is the sample price range.
{.brief-tiles}
```

## Disclosure callout

Use once, near the top, for anything the reader should weigh before trusting the page: who wrote it, what was read and when.

**Disclosure:** Sample text. We make one of the products compared here. We read each vendor's own pages on a stated date, and every cell links to the page it came from.
{.disclosure}

```markdown
**Disclosure:** We make one of the products compared here...
{.disclosure}
```

## Comparison table: prices

Use when the rows are like things the reader is choosing between. Cells starting "Yes", "Published" or "Not published" get a status chip; dollar amounts and day counts show in the accent face; the `data-ours` row is tinted and tagged; `data-icons` puts an icon on each column header; `data-cta` puts the trial button under the "Ours" tag.

| Tool | Published price | Free period | Starts without a card |
|---|---|---|---|
| Our product | $99/mo <small>no note cap</small> | 14 days | Yes |
| Tool A | $39/mo <small>40 notes</small><br>$79/mo <small>unlimited</small> | 7 days | Yes |
| Tool B | $19 the first month, then $69/mo | 7 days | Not published |
| Tool C | Free plan $0 <small>text only</small> | Yes <small>length not published</small> | Yes |
{.table-compare .table-prices data-ours="Our product" data-cta="gallery_top" data-icons="org,tag,clock,card"}

A dash means the vendor does not publish it. Sample note line.
{.table-note}

```markdown
| Tool | Published price | Free period | Starts without a card |
|---|---|---|---|
| Our product | $99/mo <small>no note cap</small> | 14 days | Yes |
...
{.table-compare .table-prices data-ours="Our product" data-cta="gallery_top" data-icons="org,tag,clock,card"}

A dash means the vendor does not publish it.
{.table-note}
```

## Comparison table: feature matrix

The same table language for yes/no facts with a quote under each.

| Tool | Note format named | Privacy statement | Agreement |
|---|---|---|---|
| Our product | Published <br><small>"sample quote from our page"</small> | Published | Yes <small>accepted electronically</small> |
| Tool A | Not published | Not published | Yes <small>signed on request</small> |
| Tool B | Published <br><small>"sample quote from their page"</small> | Not published | Yes |
{.table-compare .table-matrix data-ours="Our product" data-icons="org,file,shield,sign"}

```markdown
| Tool | Note format named | Privacy statement | Agreement |
|---|---|---|---|
...
{.table-compare .table-matrix data-ours="Our product" data-icons="org,file,shield,sign"}
```

## Plain table

Any markdown table without a class. Wide screens show it whole; below 768 px each row stacks into a labelled block.

| Setting | Hours a week | Who is there |
|---|---|---|
| Sample setting one | Under 9 | Counselor |
| Sample setting two | 9 to 19 | Counselor and nurse |
| Sample setting three | 20 or more | Full team |

```markdown
| Setting | Hours a week | Who is there |
|---|---|---|
| Sample setting one | Under 9 | Counselor |
```

## Feature cards

Use when the article explains what a product does, one card per feature: an icon, a bold title, one or two sentences. Icons: org, chip, cloud, video, tag, clock, card, file, shield, sign, tick, lock, mic, team, user, home, bed, medic, scale, steps and more in `layouts/partials/table-icon.html`.

{{< features >}}
{{< feature icon="mic" title="Sample feature one" >}}
One or two plain sentences about it.
{{< /feature >}}
{{< feature icon="shield" title="Sample feature two" >}}
One or two plain sentences about it.
{{< /feature >}}
{{< feature icon="file" title="Sample feature three" >}}
One or two plain sentences about it.
{{< /feature >}}
{{< feature icon="tick" title="Sample feature four" >}}
One or two plain sentences about it.
{{< /feature >}}
{{< /features >}}

```markdown
{{</* features */>}}
{{</* feature icon="mic" title="Sample feature one" */>}}
One or two plain sentences about it.
{{</* /feature */>}}
...
{{</* /features */>}}
```

## Trial band

One per article, placed where the story leads to the product. The text comes from `cta_text` in the front matter. Set `cta_top: compare-row` so no automatic box appears under the hero.

{{< article-cta variant="band" >}}

```markdown
{{</* article-cta variant="band" */>}}
```

## Levels ladder

A data-driven component (from `data/asam_levels.yaml`), used on the levels of care article. Shown here with its real data.

{{< asam-levels >}}

```markdown
{{</* asam-levels */>}}
```

## Text basics

### A third-level heading

Plain paragraphs, **bold for the key phrase**, and [links](#text-basics) in the accent colour. Headings link to themselves: hover one to see the mark.

- A bulleted list item
- Another item

> A quoted line from a source, set off with a quiet rule.

## Sources

Numbered sources at the foot, two columns on wide screens.

1. Sample source one: <https://example.com/one>
2. Sample source two: <https://example.com/two>
3. Sample source three: <https://example.com/three>
{.table-sources}

```markdown
1. Sample source one: <https://example.com/one>
{.table-sources}
```
