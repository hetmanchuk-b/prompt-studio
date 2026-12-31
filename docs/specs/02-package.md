# Recommended catalog package

[Stage 2.1](02-catalog.md) · [Import rules](02-import.md) · [Identity](../adr/006-catalog-identity.md)

## Source and terms

Use the public [newtextdoc1111/danbooru-tag-csv snapshot](https://huggingface.co/datasets/newtextdoc1111/danbooru-tag-csv/tree/fdf2772213f13d46bff60fc5ebd876e1a811a053) at revision `fdf2772213f13d46bff60fc5ebd876e1a811a053`. Both pinned HTTPS downloads worked without credentials. On explicit request use the dataset's `resolve/<revision>/<filename>` URLs. Verify both files before activation. Review new revisions before changing the pin.

The [dataset card](https://huggingface.co/datasets/newtextdoc1111/danbooru-tag-csv/blob/fdf2772213f13d46bff60fc5ebd876e1a811a053/README.md) declares MIT and credits [itterative/danbooru_wikis_full](https://huggingface.co/datasets/itterative/danbooru_wikis_full) and [trojblue/danbooru2025-metadata](https://huggingface.co/datasets/trojblue/danbooru2025-metadata). The [MIT terms](https://opensource.org/license/mit) allow use, modification and redistribution with copyright and permission notices in copies or substantial portions. Retain the publisher, revision, source and credit links, MIT text and supplied notices with managed copies. The pinned tree lacks the linked standalone license file. Do not invent a copyright notice. Resolve any missing notices before bundling or redistributing substantial data, including through archives. Keep the package out of the checkout.

## Verified bytes and layout

Both SHA-256 digests and sizes matched the [published LFS metadata](https://huggingface.co/api/datasets/newtextdoc1111/danbooru-tag-csv/tree/fdf2772213f13d46bff60fc5ebd876e1a811a053). Total transfer is 104,829,499 bytes before indexing.

| File                             |       Bytes | SHA-256                                                            |
| -------------------------------- | ----------: | ------------------------------------------------------------------ |
| `danbooru_tags.csv`              |   1,565,830 | `a48e1e63b81e8e4fc3091c660fd763e9d05e19beea3b98d1ee78d00ed10ac9d3` |
| `danbooru_tags_cooccurrence.csv` | 103,263,669 | `29bf95d3dd2f4b1038ac26b3fee371ebbe67d9b622b32d274c9486dbde56077a` |

Both files use UTF-8 without BOM, CRLF, commas and standard CSV double quoting with doubled embedded quotes. Preserve literal backslashes. Parse records before interpreting fields. Neither file supplies external IDs.

- `tag,category,count,alias` has 32,259 distinct canonical names. Match exact names within this source. [Category codes](https://raw.githubusercontent.com/danbooru/danbooru/master/app/logical/tag_category.rb) present are General (0, 17,251 rows), Copyright (3, 3,256) and Character (4, 11,752). Artist (1) and Meta (5) remain valid for other sources. Integer post counts range from 100 to 4,974,288. Decode the last field as comma-separated aliases after CSV unquoting. 11,809 cells are empty. Preserve multilingual aliases as supplied. No descriptions or translation fields are provided.
- `tag_a,tag_b,count` has 3,236,959 data records. Resolve both names against this revision. Accept positive whole counts including decimal notation such as `3816210.0`. Reject fractional and nonfinite values. Exact matching left 2,629 rows with unknown endpoints. Report these separately and skip them. The remaining 3,234,330 unordered pairs cover 30,890 tags, with counts from 100 to 3,816,210. No self-pairs or duplicate unordered pairs were found among resolved rows.

## Recommendation limits

The [publisher's project](https://github.com/newtextdoc1111/ComfyUI-Autocomplete-Plus) describes a filtered snapshot with a minimum post score of 5, minimum tag and pair frequencies of 100 and exclusion of names containing `(cosplay)`. Labels can include adult content. Counts can differ from the live site. Missing pairs do not demonstrate incompatibility.

Each count measures joint occurrences in either order. It gives no probability or directional implication. No verified Implies data is present. Raw frequency favors common subjects. For example, the leading neighbor of `winter` by count was `1girl` (6,255), followed by `snow` (5,839). Dividing by the geometric mean of both post counts ranked `snow` first. Evaluate this alternative in 2.6 before selecting a ranking. Keep the raw count available separately.
