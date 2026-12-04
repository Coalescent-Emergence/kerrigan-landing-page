# Publish checks: what-happens-after-residential-treatment

Run 2026-12-03 on content/92-publish, `hugo --gc --minify` without --buildDrafts, then
`articlecheck page --publish-day 2026-12-03 --site <public> content/articles/what-happens-after-residential-treatment.md`
(content-engine origin/main 679fe56).

- Q7 date clause: PASS. datePublished, date and publish day are 2026-12-03.
- Q8: PASS. https://latentworx.com/articles/what-happens-after-residential-treatment/ is in the sitemap.
- Q9 (note): 2267 body words against the 1,200-2,000 range.
- Q11: PASS. No reviewedBy, MedicalWebPage or medically/clinically reviewed.
- Page verdict: PASS, 0 blockers.
