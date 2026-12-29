const fs=require('node:fs');
const path=require('node:path');
process.chdir(path.join(__dirname,'..'));
const riftLight=fs.readFileSync('site/rift-light.svg','utf8');
const out='.stage/pages';
fs.mkdirSync(out,{recursive:true});
for(const file of ['public/rift.png','public/icon.png','docs/social-preview.jpg','docs/media/demo.vtt','docs/media/demo-pl.vtt','demo-output/output.mp4','demo-output/output-pl.mp4','demo-output/frames/demo.jpg','demo-output/frames/demo-pl.jpg','docs/screenshots/library-en.png','docs/screenshots/library-pl.png','docs/screenshots/stats-en.png','docs/screenshots/stats-pl.png','site/style.css']){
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
 const title=t('Your Windows game library on Linux','Twoja biblioteka gier Windows na Linuksie');
 const url=pages[lang];
 const pageTitle=t('WineRift — Wine and Proton game launcher for Linux','WineRift — menedżer gier na Linuksa z obsługą Wine i Protona');
 const description=t(
   'Bring Steam, GOG and Epic Games together in WineRift. Launch Windows games on Linux with Wine or Proton, back up saves and track playtime.',
   'Połącz konta Steam, GOG i Epic Games w WineRift. Uruchamiaj gry Windows na Linuksie przez Wine lub Proton, twórz kopie zapisów i sprawdzaj czas gry.'
 );
 const preview=base+'social-preview.jpg';
 const application={
   '@context':'https://schema.org','@type':'SoftwareApplication','@id':base+'#software',
   name:'WineRift',url,description,inLanguage:lang,operatingSystem:'Linux',
   applicationCategory:'UtilitiesApplication',softwareVersion:version,
   image:preview,screenshot:base+`library-${lang}.png`,downloadUrl:release,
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
<link rel="icon" href="icon.png"><link rel="stylesheet" href="style.css?v=sections1">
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
<p>${t('Link your','Połącz konta')} <a href="#integrations">${t('Steam, GOG and Epic Games','Steam, GOG i Epic Games')}</a>${t(' accounts. Browse your games in one library and launch them with Wine or Proton.','. Przeglądaj gry w jednej bibliotece i uruchamiaj je przez Wine lub Proton.')}</p>
<div class="buttons"><a class="btn" href="#download">↓ &nbsp;${t('Download beta','Pobierz betę')}</a><a class="btn ghost" href="#demo">▷ &nbsp;${t('Watch','Zobacz')} · 0:48</a></div>
</div></section>
<section class="wrap" id="integrations" aria-labelledby="stores-title">
<small>01 &nbsp; / &nbsp; ${t('Integrations','Integracje')}</small>
<h2 id="stores-title">${t('Three stores, one library.','Trzy sklepy, jedna biblioteka.')}</h2>
<div class="stores">
<article><h3>Steam</h3><p>${t('WineRift detects installed games. Link your account to sync your library and playtime. The Steam client handles new installs.','WineRift wykrywa zainstalowane gry. Połącz konto, żeby zsynchronizować bibliotekę i czas gry. Nowe gry zainstalujesz przez klienta Steam.')}</p></article>
<article><h3>GOG</h3><p>${t('Install games directly from WineRift. Choose a language and whether to include your DLC, then check for updates in the app.','Instaluj gry bezpośrednio w WineRift. Wybierz język i zdecyduj, czy pobrać posiadane dodatki. W aplikacji sprawdzisz też aktualizacje.')}</p></article>
<article><h3>Epic Games</h3><p>${t('Browse your collection, queue downloads and update or repair installed games without leaving WineRift.','Przeglądaj kolekcję, dodawaj gry do kolejki pobierania, instaluj aktualizacje i naprawiaj pliki gier bez wychodzenia z WineRift.')}</p></article>
</div></section>
<section id="features" class="wrap"><small>02 &nbsp; / &nbsp; ${t('Library','Biblioteka')}</small>
<h2>${t('Keep the setup that works.','Zachowaj ustawienia, które działają.')}</h2>
<div class="split"><a href="library-${lang}.png"><img class="shot" src="library-${lang}.png" alt="${t('WineRift game library with cover art and favorites','Biblioteka gier WineRift z okładkami i ulubionymi grami')}" width="1390" height="1040"></a>
<div>${[
[t('One profile per game','Osobny profil każdej gry'),t('Pick a runtime and review network access in Firejail. Resume a finished installation if you still need to choose the EXE.','Wybierz środowisko i sprawdź dostęp do sieci w Firejail. Gdy po instalacji pozostaje wybór EXE, wróć do niej w kreatorze.')],
[t('Try a different look','Zmień wygląd gry'),t('Switch ReShade presets and check the shader compilation log. On supported setups, change mod order without replacing the original files.','Zmieniaj presety ReShade i sprawdzaj log kompilacji shaderów. W obsługiwanych konfiguracjach zmieniaj kolejność modów bez nadpisywania oryginałów.')],
[t('Look after your saves','Zadbaj o zapisy'),t('Select a save folder, take a backup before experimenting and restore it from the app.','Wskaż folder zapisów, zrób kopię przed eksperymentami i przywróć ją z poziomu aplikacji.')]].map(([a,b])=>`<article><h3>${a}</h3><p>${b}</p></article>`).join('')}</div></div></section>
<section class="wrap split reverse" id="statistics"><div><small>03 &nbsp; / &nbsp; ${t('Statistics','Statystyki')}</small><h2>${t('Pick up where you left off.','Wróć do ostatniej sesji.')}</h2>
<p>${t('Sort by last launch, see your weekly playtime or open the session history for a single game. Your library stays on your computer. No WineRift account required.','Sortuj według ostatniego uruchomienia, zobacz czas gry w tym tygodniu lub przejrzyj sesje wybranego tytułu. Biblioteka zostaje na komputerze. Nie potrzebujesz konta WineRift.')}</p></div>
<a href="stats-${lang}.png"><img class="shot" loading="lazy" src="stats-${lang}.png" alt="${t('WineRift playtime statistics and session history','Statystyki czasu gry i historia sesji w WineRift')}" width="1390" height="1040"></a></section>
<section class="wrap" id="demo"><small>04 &nbsp; / &nbsp; ${t('Walkthrough','Prezentacja')}</small><h2>${t('See WineRift in action.','Zobacz WineRift w akcji.')}</h2>
<video controls playsinline preload="none" poster="demo${pl?'-pl':''}.jpg?v=${version}" width="1920" height="1080" src="output${pl?'-pl':''}.mp4?v=${version}">
<track kind="${pl?'subtitles':'captions'}" label="English" srclang="en" src="demo.vtt?v=${version}">
<track kind="${pl?'captions':'subtitles'}" label="Polski" srclang="pl" src="demo-pl.vtt?v=${version}">
</video>
<p class="note">${t('The tour uses simulated accounts, game libraries, downloads and play sessions. Game availability and compatibility vary.','W filmie użyliśmy przykładowych kont i bibliotek. Pobieranie i sesje gry są symulowane. Dostępność i zgodność gier mogą się różnić.')} <a href="${repo}/blob/main/ARTWORK_CREDITS.md">${t('Artwork credits','Autorzy grafik')} ↗</a></p></section>
<section class="wrap" id="download"><small>v${version} &nbsp; / &nbsp; Linux x86-64</small><h2>${t('Download WineRift','Pobierz WineRift')}</h2>
<p>${t('Choose the Debian package on Ubuntu for the included AppArmor profile. Games and Wine are installed separately.','Na Ubuntu wybierz pakiet .deb z profilem AppArmor. Gry i Wine instalujesz osobno.')}</p>
<div class="buttons"><a class="btn" href="${download}wine-game-manager_0.1.0-10_amd64.deb">↓ &nbsp; Ubuntu · .deb</a><a class="btn ghost" href="${download}WineRift-0.1.0-x86_64.AppImage">↓ &nbsp; AppImage</a></div>
<p class="note">${t('Link accounts in Settings. GOG and Epic Games support is experimental. Steam Store lookups, remote Steam artwork, news and HowLongToBeat searches are disabled.','Konta połączysz w ustawieniach. Obsługa GOG i Epic Games jest eksperymentalna. Wyszukiwanie w sklepie Steam, pobieranie grafik i wiadomości Steam oraz zapytania do HowLongToBeat są wyłączone.')}</p>
<a href="${install}">${t('Installation guide','Instrukcja instalacji')}</a> &nbsp; · &nbsp; <a href="${release}">${t('Signatures and checksums','Podpisy i sumy kontrolne')}</a></section>
</main><footer class="wrap"><a class="logo" href="#top">${brand}</a><a href="${repo}/issues/new/choose">${t('Feedback','Zgłoś uwagę')}</a><a href="${repo}/blob/main/LICENSE">MIT</a><a href="${repo}/blob/main/PRIVACY.md">${t('Privacy (PL)','Prywatność')}</a></footer></body></html>`;
 fs.writeFileSync(out+'/'+(pl?'pl':'index')+'.html',html);
}
