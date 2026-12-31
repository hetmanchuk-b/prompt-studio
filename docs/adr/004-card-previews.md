# 004 · Card preview storage

Stage 1.4 keeps one sanitized full image and a derived thumbnail per card in a separate SQLite table in the private profile. A new image gets a new ID. Card reads select IDs only. Media requests read just the requested representation.

This makes replacing or removing a preview atomic with editing its card. Canceling a draft leaves no server files to collect. The trade-off is a larger database and temporary base64 overhead during upload. Limit input size and decoded pixels, process images before opening a write transaction and retain a 1 MiB limit on serialized card fields excluding the preview. Only card write routes accept the larger transport payload.

For portable archives, write the managed PNG under a relative media reference and regenerate the thumbnail during restore. This decision covers library previews only.
