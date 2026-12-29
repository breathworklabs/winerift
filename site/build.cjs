const fs=require('node:fs');
const path=require('node:path');
process.chdir(path.join(__dirname,'..'));
const riftLight=fs.readFileSync('site/rift-light.svg','utf8');
const out='.stage/pages';
fs.mkdirSync(out,{recursive:true});
const shots=['library','stats','steam','gog','epic'].flatMap(view=>
 ['en','pl'].map(lang=>`docs/screenshots/${view}-${lang}.png`)
);
for(const file of ['public/rift.png','public/icon.png','docs/social-preview.jpg','docs/media/demo.vtt','docs/media/demo-pl.vtt','demo-output/output.mp4','demo-output/output-pl.mp4','demo-output/frames/demo.jpg','demo-output/frames/demo-pl.jpg',...shots,'site/style.css']){
 fs.copyFileSync(file,path.join(out,path.basename(file)));
}
fs.writeFileSync(out+'/.nojekyll','');
const repo='https://github.com/breathworklabs/winerift';
const base='https://breathworklabs.github.io/winerift/';
const pages={en:base,pl:base+'pl.html'};
const version=require('../package.json').previewVersion.slice(1);
const release=repo+'/releases/tag/v'+version;
const download=repo+'/releases/download/v'+version+'/';
fs.writeFileSync(out+'/sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Object.values(pages).map(url=>`  <url><loc>${url}</loc></url>`).join('\n')}
</urlset>
`);
for(const lang of Object.keys(pages)){
 const pl=lang==='pl',t=(en,po)=>pl?po:en;
 const screenshot=(view,alt)=>{
   const src=`${view}-${lang}.png?v=${version}`;
   return `<a class="preview ${view}" href="${src}"><img class="shot" loading="lazy" src="${src}" alt="${alt}" width="1390" height="1040"></a>`;
 };
 const title=t('Your Windows game library on Linux','Twoja biblioteka gier Windows na Linuksie');
 const url=pages[lang];
 const pageTitle=t('WineRift — Wine and Proton game launcher for Linux','WineRift — menedżer gier na Linuksa z obsługą Wine i Protona');
 const description=t(
   'Manage Steam, GOG, Epic Games and local Windows games on Linux. Filter by installation status, track playtime and back up saves with WineRift.',
   'Połącz gry ze Steam, GOG i Epic Games z lokalnymi grami Windows na Linuksie. W WineRift sprawdzisz stan instalacji i czas gry oraz zrobisz kopie zapisów.'
 );
 const preview=base+'social-preview.jpg';
 const application={
   '@context':'https://schema.org','@type':'SoftwareApplication','@id':base+'#software',
   name:'WineRift',url,description,inLanguage:lang,operatingSystem:'Linux',
   applicationCategory:'UtilitiesApplication',softwareVersion:version,
   image:preview,screenshot:shots.filter(f=>f.endsWith('-'+lang+'.png')).map(f=>base+path.basename(f)),downloadUrl:release,
   license:repo+'/blob/main/LICENSE',offers:{'@type':'Offer',price:0,priceCurrency:'USD',url:url+'#download'}
 };
 const brand='<b>Wine<span>Rift</span></b>';
 const install=repo+'/blob/main/'+t('docs/INSTALL.md','packaging/INSTALL-PL.md');
 const html=`<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="google-site-verification" content="R3CWR70JQqBLid2LypcAfmQc0CaxYOTRNfndF-ZHu4g" />
<title>${pageTitle}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="en" href="${pages.en}">
<link rel="alternate" hreflang="pl" href="${pages.pl}">
<link rel="alternate" hreflang="x-default" href="${pages.en}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WineRift">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${t('en_US','pl_PL')}">
<meta property="og:locale:alternate" content="${t('pl_PL','en_US')}">
<meta property="og:title" content="${pageTitle}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${preview}">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(application)}</script>
<meta name="theme-color" content="#08121e">
<link rel="icon" href="icon.png"><link rel="stylesheet" href="style.css?v=gallery1">
</head><body>
<header><nav class="wrap"><a class="logo" href="#top"><img src="icon.png" alt="" width="34" height="34">${brand}</a>
<a class="desktop" href="#integrations">${t('Integrations','Integracje')}</a>
<a class="desktop" href="#features">${t('Features','Funkcje')}</a><a href="${repo}">GitHub ↗</a>
<a class="lang" href="${t('pl.html','./')}" lang="${t('pl','en')}">${t('Polski','English')}</a></nav></header>
<main id="top">
<section class="hero">
<input class="pause" type="checkbox" aria-label="${t('Pause background animation','Wstrzymaj animację tła')}">
<div class="sky" aria-hidden="true">${riftLight}</div>
<div class="wrap"><small>Linux x86-64 &nbsp; / &nbsp; ${t('Free and open source','Za darmo · Open source')}</small>
<h1>${brand}</h1><h2>${title}</h2>
<p>${t('Browse games from','Przeglądaj gry ze')} <a href="#integrations">${t('Steam, GOG and Epic Games','Steam, GOG i Epic Games')}</a>${t(' alongside your local games. Choose Wine or Proton for each Windows game you add.',' razem z grami z dysku. Dla każdej dodanej gry Windows wybierz Wine lub Proton.')}</p>
<div class="buttons"><a class="btn" href="#download">↓ &nbsp;${t('Download beta','Pobierz betę')}</a><a class="btn ghost" href="#demo">▷ &nbsp;${t('Watch','Zobacz')} · 0:48</a></div>
</div></section>
<section class="wrap" id="integrations" aria-labelledby="stores-title">
<small>01 &nbsp; / &nbsp; ${t('Integrations','Integracje')}</small>
<h2 id="stores-title">${t('Three stores, one library.','Trzy sklepy, jedna biblioteka.')}</h2>
<div class="columns stores">
<article><h3>Steam</h3><p>${t('See installed games without signing in. Link Steam to sync your library and playtime. The Steam client handles new installs.','Zobacz zainstalowane gry bez logowania. Połącz konto, aby pobrać listę gier i czas gry. Nowe tytuły instaluje klient Steam.')}</p>
${screenshot('steam',t('Steam list with playtime, disk usage and installation status','Lista gier Steam z czasem gry, zajętym miejscem i stanem instalacji'))}</article>
<article><h3>GOG</h3><p>${t('Choose a language and decide whether to include your DLC. Compare the download size with the space the game will need on disk.','Wybierz język i zdecyduj, czy pobrać dodatki. Przed instalacją porównaj rozmiar pobierania z miejscem potrzebnym na dysku.')}</p>
${screenshot('gog',t('GOG installation options with DLC selected and estimated sizes','Instalacja gry GOG z zaznaczonymi dodatkami i szacowanymi rozmiarami'))}</article>
<article><h3>Epic Games</h3><p>${t('Queue downloads, check progress and pause or resume a transfer. You can also update a game or repair its files.','Śledź postęp w kolejce pobierania. Wstrzymuj i wznawiaj pobieranie, instaluj aktualizacje lub naprawiaj pliki gier.')}</p>
${screenshot('epic',t('Epic Games download showing progress, transfer speed and pause control','Pobieranie gry z Epic Games z paskiem postępu, prędkością i przyciskiem pauzy'))}</article>
</div>
<p class="note">${t('Select a screenshot to enlarge it. Store libraries and downloads are simulated.','Kliknij zrzut ekranu, aby go powiększyć. Biblioteki sklepów i pobieranie są symulowane.')}</p></section>
<section id="features" class="wrap"><small>02 &nbsp; / &nbsp; ${t('Library','Biblioteka')}</small>
<h2>${t('What’s ready to play?', 'W co możesz zagrać od razu?')}</h2>
<div class="split">${screenshot('library',t('WineRift library with 5 installed games out of 12 across four sources','Biblioteka WineRift z 5 zainstalowanymi grami spośród 12 z czterech źródeł'))}
<div>${[
[t('Filter by installation status','Filtruj według stanu instalacji'),t('Show installed games or browse titles you can install. The counters next to each source show how many are ready out of the total.','Wybierz „Zainstalowane” lub „Do instalacji”. Liczniki przy nazwach sklepów pokazują, ile gier z biblioteki masz już na dysku.')],
[t('Switch between covers and a list','Siatka okładek lub lista'),t('Browse by cover or switch to a list to compare playtime and disk usage. Use Ctrl+F to jump to a title.','Przeglądaj okładki lub porównaj czas gry i zajęte miejsce na liście. Naciśnij Ctrl+F, żeby wyszukać tytuł.')],
[t('Build your own collections','Twórz własne kolekcje'),t('Put games from different stores in one collection. A game can belong to several collections at once.','Grupuj gry z różnych sklepów w jednej kolekcji. Ten sam tytuł możesz dodać do kilku kolekcji.')]].map(([a,b])=>`<article><h3>${a}</h3><p>${b}</p></article>`).join('')}</div></div>
<div class="columns profiles">
<article><h3>${t('Per-game profiles','Profile gier')}</h3><p>${t('Choose Wine or Proton, set network access in Firejail and reuse a working setup as a template.','Wybierz Wine lub Proton, ustaw dostęp do sieci w Firejail i zapisz sprawdzoną konfigurację jako szablon.')}</p></article>
<article><h3>${t('ReShade and mods','ReShade i mody')}</h3><p>${t('Switch ReShade presets. For supported games, review mod conflicts and choose which files take priority.','Zmieniaj presety ReShade. W obsługiwanych grach sprawdzaj konflikty modów i ustalaj kolejność plików.')}</p></article>
<article><h3>${t('Save backups','Kopie zapisów')}</h3><p>${t('Back up a save folder before testing a mod. Restore the backup to the same game or a new installation.','Zrób kopię zapisów przed testem moda. Przywróć ją w tej samej grze lub po ponownej instalacji.')}</p></article>
</div></section>
<section class="wrap split reverse" id="statistics"><div><small>03 &nbsp; / &nbsp; ${t('Statistics','Statystyki')}</small><h2>${t('Where did the week go?','Ile czasu spędzasz w grze?')}</h2>
<p>${t('Compare the last 7 days, 30 days or your full history. Check your longest session and see which games you played most.','Wybierz ostatnie 7 dni, 30 dni lub całą historię. Zobacz, ile trwała najdłuższa sesja i którym grom poświęcasz najwięcej czasu.')}</p>
<p>${t('WineRift keeps session history on your computer. It shows Steam’s playtime separately so the same session never counts twice.','WineRift przechowuje historię sesji na komputerze. Czas ze Steam pokazuje osobno, żeby nie liczyć tej samej sesji dwa razy.')}</p></div>
${screenshot('stats',t('Separate WineRift and Steam rankings, a seven-day chart and session history','Osobne rankingi WineRift i Steam, wykres z siedmiu dni i historia sesji'))}</section>
<section class="wrap" id="demo"><small>04 &nbsp; / &nbsp; ${t('Walkthrough','Prezentacja')}</small><h2>${t('See WineRift in action.','Zobacz WineRift w akcji.')}</h2>
<video controls playsinline preload="none" poster="demo${pl?'-pl':''}.jpg?v=${version}" width="1920" height="1080" src="output${pl?'-pl':''}.mp4?v=${version}">
<track kind="${pl?'subtitles':'captions'}" label="English" srclang="en" src="demo.vtt?v=${version}">
<track kind="${pl?'captions':'subtitles'}" label="Polski" srclang="pl" src="demo-pl.vtt?v=${version}">
</video>
<p class="note">${t('The screenshots and tour use simulated accounts, libraries, downloads and play sessions. Game availability and compatibility vary.','Na zrzutach i w filmie użyliśmy przykładowych kont i bibliotek. Pobieranie i sesje gry są symulowane. Dostępność i zgodność gier mogą się różnić.')} <a href="${repo}/blob/main/ARTWORK_CREDITS.md">${t('Artwork credits','Autorzy grafik')} ↗</a></p></section>
<section class="wrap" id="download"><small>v${version} &nbsp; / &nbsp; Linux x86-64</small><h2>${t('Download WineRift','Pobierz WineRift')}</h2>
<p>${t('Choose the Debian package on Ubuntu for the included AppArmor profile. Games and Wine are installed separately.','Na Ubuntu wybierz pakiet .deb z profilem AppArmor. Gry i Wine instalujesz osobno.')}</p>
<div class="buttons"><a class="btn" href="${download}wine-game-manager_0.1.0-10_amd64.deb">↓ &nbsp; Ubuntu · .deb</a><a class="btn ghost" href="${download}WineRift-0.1.0-x86_64.AppImage">↓ &nbsp; AppImage</a></div>
<p class="note">${t('Link accounts in Settings. GOG and Epic Games support is experimental. Steam Store lookups, remote Steam artwork, news and HowLongToBeat searches are disabled.','Konta połączysz w ustawieniach. Obsługa GOG i Epic Games jest eksperymentalna. Wyszukiwanie w sklepie Steam, pobieranie grafik i wiadomości Steam oraz zapytania do HowLongToBeat są wyłączone.')}</p>
<a href="${install}">${t('Installation guide','Instrukcja instalacji')}</a> &nbsp; · &nbsp; <a href="${release}">${t('Signatures and checksums','Podpisy i sumy kontrolne')}</a></section>
</main><footer class="wrap"><a class="logo" href="#top">${brand}</a><a href="${repo}/issues/new/choose">${t('Feedback','Zgłoś uwagę')}</a><a href="${repo}/blob/main/LICENSE">MIT</a><a href="${repo}/blob/main/PRIVACY.md">${t('Privacy (PL)','Prywatność')}</a></footer></body></html>`;
 fs.writeFileSync(out+'/'+(pl?'pl':'index')+'.html',html);
}
