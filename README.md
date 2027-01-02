# Marginalia

A personal writing assistant for academic work in Microsoft Word (Mac and Windows).

## Set up

**Put it online (once).** Word can only load an add-in from a web address. This holds the program only, never your documents or your Gemini key.

1. Unzip the download. Open the `marginalia` folder.
2. On github.com choose **New repository**. Name it `marginalia`, choose **Public**, and create it.
3. Choose **uploading an existing file**. Drag in everything *inside* the `marginalia` folder, including the subfolders. Wait for the upload to finish (about 20 MB), then choose **Commit changes**.
4. Go to **Settings > Pages**. Under Branch choose **main**, then **Save**.
5. After a few minutes open `https://YOUR-GITHUB-NAME.github.io/marginalia/`.

**Install it (on each computer).** Follow the steps on that page.

**Turn on Gemini (optional).** In the panel open **Settings**, follow the link to get a key, paste it, say whether it is free or paid, and choose **Save and test key**. Do this on each computer. On a shared computer, remove the key when you finish.

## What sends text out of your computer

| Feature | Where the text goes |
|---|---|
| Suggestions as you write | Nowhere. Checked on your computer |
| Names, abbreviations and citations; AI-use statement | Nowhere |
| Sentences to search for overlap | Only the phrase you click goes to Google Scholar |
| Your profile (what you accept, ignore, undo and report, with whole sentences) | Nowhere, unless you tick Gemini in the Profile tab or share an exported file yourself |
| Find papers in PubMed | Only the words in the search box go to PubMed, when you press Search |
| Anything "with Gemini" | Google. Rewriting one sentence, or asking for other words, also sends the sentences next to it |

With a **free** Gemini key, Google may use your text to improve its products. Use a **paid** key for unpublished papers and grants. Do not send manuscripts you are peer reviewing.

## Good to know

- Your profile is kept in Word's storage on each computer, never in this repository. Do not upload an exported feedback file here: the repository is public.
- Clearing Word's add-in cache can erase the profile. Export it now and then, and use Import to restore it or copy it to another computer.
- Suggestions appear while the panel is open. Word forgets the underlines when you close the document, and they return when you open the panel again.
- Underlines in the text need a Microsoft 365 subscription. One-time versions such as Office 2024 do not show them. There, click a word in your document and its suggestion comes to the top of the panel.
- The offline checker misses some errors. Use "Deeper check with Gemini" for a fuller pass.
- Rewrites change only the words that differ, so italics and reference-manager fields around them are left alone. Edits inside a Zotero, EndNote or Mendeley citation can break its link.
- This does not replace Turnitin or iThenticate.

## Credits

Offline grammar and spelling by [Harper](https://writewithharper.com), Apache 2.0 license (in `vendor/harper`).
