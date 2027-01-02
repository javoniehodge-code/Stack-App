// What each app puts on the clipboard for a short list (smart paste pack, Jan 2 2027): the formatted version
// (text/html) and the plain text, written after each app's real copy format. Used by smart-paste.e2e.mjs.
// They're stand-ins: the real check is pasting from each app into a preview.

export const APPS = {
  // Google Docs: everything inside <b style="font-weight:normal" id="docs-internal-guid-…">, bold as font-weight:700,
  // links sometimes wrapped in google.com/url?q=.
  "google-docs": {
    html: `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-6f1e"><p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;"><span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;font-weight:700;">Audio</span></p><p dir="ltr" style="line-height:1.38;"><a href="https://www.google.com/url?q=https://www.nexusmods.com/stardewvalley/mods/5765&amp;sa=D" style="text-decoration:none;"><span style="font-size:11pt;color:#1155cc;font-weight:400;text-decoration:underline;">Sounds of the Valley</span></a></p><p dir="ltr"><span style="font-size:11pt;font-weight:700;">Buildings</span></p><p dir="ltr"><a href="https://www.nexusmods.com/stardewvalley/mods/1208"><span style="font-size:11pt;color:#1155cc;font-weight:400;">Way Back Pelican Town</span></a></p><p dir="ltr"><a href="https://www.nexusmods.com/stardewvalley/mods/3047"><span style="font-size:11pt;color:#1155cc;font-weight:400;">Gothic Seasonal Garage</span></a><span style="font-size:11pt;font-weight:400;"> - needs Tractor Mod</span></p><p dir="ltr"><span style="font-size:11pt;font-weight:400;">• Medieval Stable</span></p><p dir="ltr"><span style="font-size:11pt;font-weight:400;">https://example.com/mods/4542</span></p><br><p dir="ltr"><span style="font-size:11pt;font-weight:700;">Tips</span></p><ol style="margin-top:0;margin-bottom:0;"><li dir="ltr" aria-level="1" style="list-style-type:decimal;"><p dir="ltr" role="presentation"><span style="font-size:11pt;font-weight:400;">Back up your save first</span></p></li><li dir="ltr" aria-level="1" style="list-style-type:decimal;"><p dir="ltr" role="presentation"><span style="font-size:11pt;font-weight:400;">Add one mod at a time</span></p></li></ol></b>`,
    text: "Audio\nSounds of the Valley\nBuildings\nWay Back Pelican Town\nGothic Seasonal Garage - needs Tractor Mod\n• Medieval Stable\nhttps://example.com/mods/4542\n\nTips\nBack up your save first\nAdd one mod at a time",
    expect: { items: 7, sections: 3, links: 4, title: "" },
  },
  // Apple Notes (Mac): a full HTML page, the note's title a big bold span, lists as <ul>, lines as <div>…<br></div>.
  "apple-notes": {
    html: `<html><head><meta http-equiv="content-type" content="text/html; charset=utf-8"><style type="text/css">li.li1{margin:0}</style></head><body><div><b><span style="font-size: 24px">Tokyo eats</span></b><br></div><div><b>Ramen</b><br></div><ul class="ul1"><li class="li1">Fuunji<br></li><li class="li1"><a href="https://fuunji.com">Fuunji site</a> - tsukemen, go early<br></li><li class="li1">Ichiran<br><ul class="ul1"><li class="li1">open 24 hours</li></ul></li></ul><div><b>Sushi</b><br></div><ul class="ul1"><li class="li1">Sushi Dai<br></li><li class="li1">Uogashi Nihon-Ichi</li></ul><div><br></div></body></html>`,
    text: "Tokyo eats\nRamen\n•\tFuunji\n•\tFuunji site - tsukemen, go early\n•\tIchiran\n\t◦\topen 24 hours\nSushi\n•\tSushi Dai\n•\tUogashi Nihon-Ichi",
    expect: { items: 5, sections: 2, links: 1, title: "Tokyo eats" },
  },
  // Word (Mac/Windows): MsoListParagraph lines with the bullet in a mso-list:Ignore span, levels in the style.
  word: {
    html: `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style><!-- p.MsoNormal{margin:0} --></style></head><body lang=EN-US style='tab-interval:.5in'><!--StartFragment--><h1>Reading list<o:p></o:p></h1><p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]><a href="https://www.penguinrandomhouse.com/books/352/dune">Dune</a><o:p></o:p></p><p class=MsoListParagraphCxSpMiddle style='margin-left:1.0in;text-indent:-.25in;mso-list:l0 level2 lfo1'><![if !supportLists]><span style='font-family:"Courier New"'><span style='mso-list:Ignore'>o<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>Read the sequel too<o:p></o:p></p><p class=MsoListParagraphCxSpLast style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>Foundation<o:p></o:p></p><!--EndFragment--></body></html>`,
    text: "Reading list\n·       Dune\no   Read the sequel too\n·       Foundation",
    expect: { items: 2, sections: 0, links: 1, title: "Reading list" },
  },
  // A web page: headings and a list, with a script, a javascript: link, an image and hidden words that must not get in.
  "web-page": {
    html: `<h1>Best national parks</h1><script>window.__pwned = 1</script><style>li{color:red}</style><h2>West</h2><ul><li><a href="https://www.nps.gov/yose/index.htm">Yosemite</a>: granite cliffs and waterfalls</li><li><img src="x" onerror="window.__pwned=1">Zion</li><li><span style="display:none">SECRET</span>Arches</li></ul><h2>East</h2><ul><li><a href="javascript:window.__pwned=1">Acadia</a></li><li>Great Smoky Mountains</li></ul>`,
    text: "Best national parks\nWest\nYosemite: granite cliffs and waterfalls\nZion\nArches\nEast\nAcadia\nGreat Smoky Mountains",
    expect: { items: 5, sections: 2, links: 1, title: "Best national parks" },
  },
  // Notion: plain semantic HTML, a to-do block with a checkbox div.
  notion: {
    html: `<meta charset="utf-8"><h2>Packing</h2><ul><li>Passport</li><li><a href="https://www.rei.com/product/travel-adapter">Travel adapter</a></li></ul><ul class="to-do-list"><li><div class="checkbox checkbox-on"></div> <span class="to-do-children-checked">Book hotel</span></li><li><div class="checkbox checkbox-off"></div> <span class="to-do-children-unchecked">Print tickets</span></li></ul>`,
    text: "## Packing\n- Passport\n- [Travel adapter](https://www.rei.com/product/travel-adapter)\n- [x] Book hotel\n- [ ] Print tickets",
    expect: { items: 4, sections: 1, links: 1, title: "" },
  },
  // A text message: plain text only.
  "text-message": {
    text: "Groceries:\n- eggs\n- oat milk\n  the barista one\n\nHardware:\n1. nails\n2. wood glue\nhttps://www.homedepot.com/b/Hardware/N-5yc1vZc21m",
    expect: { items: 5, sections: 2, links: 1, title: "" },
  },
  // A spreadsheet column (Google Sheets): a table, one row per item; the second column becomes the note.
  spreadsheet: {
    html: `<google-sheets-html-origin><style type="text/css"><!--td {border: 1px solid #cccccc;}--></style><table xmlns="http://www.w3.org/1999/xhtml" cellspacing="0" cellpadding="0" dir="ltr" border="1" data-sheets-root="1"><colgroup><col width="180"/><col width="200"/></colgroup><tbody><tr style="height:21px;"><td style="overflow:hidden;padding:2px 3px;">Fuunji</td><td>tsukemen</td></tr><tr><td><a href="https://ichiran.com">Ichiran</a></td><td>solo booths</td></tr><tr><td>Afuri</td><td>yuzu ramen</td></tr><tr><td>Nakiryu</td></tr></tbody></table>`,
    text: "Fuunji\ttsukemen\nIchiran\tsolo booths\nAfuri\tyuzu ramen\nNakiryu",
    expect: { items: 4, sections: 0, links: 1, title: "" },
  },
};
