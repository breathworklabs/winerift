const fs=require('node:fs');
const path=require('node:path');
process.chdir(path.join(__dirname,'..'));
const out='.stage/pages';
fs.mkdirSync(out,{recursive:true});
for(const file of ['public/rift.png','public/icon.png','docs/social-preview.jpg','docs/media/demo.vtt','docs/media/demo-pl.vtt','demo-output/output.mp4','docs/screenshots/library-en.png','docs/screenshots/library-pl.png','docs/screenshots/stats-en.png','docs/screenshots/stats-pl.png','site/style.css']){
 fs.copyFileSync(file,path.join(out,path.basename(file)));
}
fs.writeFileSync(out+'/.nojekyll','');
const repo='https://github.com/breathworklabs/winerift';
const release=repo+'/releases/tag/v0.1.0-beta.1';
const download=repo+'/releases/download/v0.1.0-beta.1/';
for(const lang of ['en','pl']){
 const pl=lang==='pl',t=(en,po)=>pl?po:en;
 const title=t('Your Windows game library on Linux','Twoja biblioteka gier Windows na Linuksie');
 const brand='<b>Wine<span>Rift</span></b>';
 const install=repo+'/blob/main/'+t('docs/INSTALL.md','packaging/INSTALL-PL.md');
 const html=`<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>WineRift — ${title}</title>
<meta name="description" content="${title}. Wine, Proton, ReShade &amp; Firejail.">
<meta property="og:title" content="WineRift — ${title}">
<meta property="og:image" content="https://breathworklabs.github.io/winerift/social-preview.jpg">
<meta name="theme-color" content="#08121e">
<link rel="icon" href="icon.png"><link rel="stylesheet" href="style.css">
<link rel="alternate" hreflang="en" href="./"><link rel="alternate" hreflang="pl" href="pl.html">
</head><body>
<header><nav class="wrap"><a class="logo" href="#top"><img src="icon.png" alt="" width="34" height="34">${brand}</a>
<a class="desktop" href="#features">${t('Features','Funkcje')}</a><a href="${repo}">GitHub ↗</a>
<a class="lang" href="${t('pl.html','./')}" lang="${t('pl','en')}">${t('Polski','English')}</a></nav></header>
<main id="top">
<section class="hero"><div class="wrap"><small>Linux x86-64 &nbsp; / &nbsp; Open source</small>
<h1>${brand}</h1><h2>${title}</h2>
<p>${t('Launch games with Wine or Proton. Keep each game’s settings, saves and play history together.','Uruchamiaj gry przez Wine lub Proton. Miej ustawienia, zapisy i historię każdej gry w jednym miejscu.')}</p>
<div class="buttons"><a class="btn" href="#download">↓ &nbsp;${t('Download beta','Pobierz betę')}</a><a class="btn ghost" href="#demo">▷ &nbsp;${t('Watch','Zobacz')} · 0:48</a></div>
</div></section>
<section id="features" class="wrap"><small>01 &nbsp; / &nbsp; ${t('Library','Biblioteka')}</small>
<h2>${t('Keep the setup that works.','Zachowaj ustawienia, które działają.')}</h2>
<div class="split"><a href="library-${lang}.png"><img class="shot" src="library-${lang}.png" alt="${t('Open full library screenshot','Powiększ zrzut biblioteki')}" width="1390" height="1040"></a>
<div>${[
[t('One profile per game','Osobny profil każdej gry'),t('Pick a runtime and review network access in Firejail. Resume a finished installation if you still need to choose the EXE.','Wybierz środowisko i sprawdź dostęp do sieci w Firejail. Gdy po instalacji pozostaje wybór EXE, wróć do niej w kreatorze.')],
[t('Try a different look','Zmień wygląd gry'),t('Switch ReShade presets and check the shader compilation log. On supported setups, change mod order without replacing the original files.','Zmieniaj presety ReShade i sprawdzaj log kompilacji shaderów. W obsługiwanych konfiguracjach zmieniaj kolejność modów bez nadpisywania oryginałów.')],
[t('Look after your saves','Zadbaj o zapisy'),t('Select a save folder, take a backup before experimenting and restore it from the app.','Wskaż folder zapisów, zrób kopię przed eksperymentami i przywróć ją z poziomu aplikacji.')]].map(([a,b])=>`<article><h3>${a}</h3><p>${b}</p></article>`).join('')}</div></div></section>
<section class="wrap split reverse"><div><small>02 &nbsp; / &nbsp; ${t('Statistics','Statystyki')}</small><h2>${t('Pick up where you left off.','Wróć do ostatniej sesji.')}</h2>
<p>${t('Sort by last launch, see your weekly playtime or open the session history for a single game. Your library stays on your computer. No WineRift account required.','Sortuj według ostatniego uruchomienia, zobacz czas gry w tym tygodniu lub przejrzyj sesje wybranego tytułu. Biblioteka zostaje na komputerze. Nie potrzebujesz konta WineRift.')}</p></div>
<a href="stats-${lang}.png"><img class="shot" loading="lazy" src="stats-${lang}.png" alt="${t('Open statistics screenshot','Powiększ zrzut statystyk')}" width="1390" height="1040"></a></section>
<section class="wrap" id="demo"><small>03 &nbsp; / &nbsp; ${t('Walkthrough','Prezentacja')}</small><h2>${t('See WineRift in action.','Zobacz WineRift w akcji.')}</h2>
<video controls playsinline preload="none" poster="social-preview.jpg" width="1920" height="1080" src="output.mp4"><track kind="captions" label="English" srclang="en" src="demo.vtt"><track kind="subtitles" label="Polski" srclang="pl" src="demo-pl.vtt" ${pl?'default':''}></video>
<p class="note">${t('Demo library with simulated sessions. Game compatibility varies.','Biblioteka demonstracyjna z symulowanymi sesjami. Zgodność zależy od gry.')} <a href="${repo}/blob/main/ARTWORK_CREDITS.md">${t('Artwork credits','Autorzy grafik')} ↗</a></p></section>
<section class="wrap" id="download"><small>v0.1.0-beta.1 &nbsp; / &nbsp; Linux x86-64</small><h2>${t('Download WineRift','Pobierz WineRift')}</h2>
<p>${t('Choose the Debian package on Ubuntu for the included AppArmor profile. Games and Wine are installed separately.','Na Ubuntu wybierz pakiet .deb z profilem AppArmor. Gry i Wine instalujesz osobno.')}</p>
<div class="buttons"><a class="btn" href="${download}wine-game-manager_0.1.0-6_amd64.deb">↓ &nbsp; Ubuntu · .deb</a><a class="btn ghost" href="${download}WineRift-0.1.0-x86_64.AppImage">↓ &nbsp; AppImage</a></div>
<p class="note">${t('This beta disables Steam library lookups, cover downloads, news and HowLongToBeat requests.','W paczkach beta wyłączono wyszukiwanie w Steam, pobieranie okładek, wiadomości i zapytania do HowLongToBeat.')}</p>
<a href="${install}">${t('Installation guide','Instrukcja instalacji')}</a> &nbsp; · &nbsp; <a href="${release}">${t('Signatures and checksums','Podpisy i sumy kontrolne')}</a></section>
</main><footer class="wrap"><a class="logo" href="#top">${brand}</a><a href="${repo}/issues/new/choose">${t('Feedback','Zgłoś uwagę')}</a><a href="${repo}/blob/main/LICENSE">MIT</a><a href="${repo}/blob/main/PRIVACY.md">${t('Privacy (PL)','Prywatność')}</a></footer></body></html>`;
 fs.writeFileSync(out+'/'+(pl?'pl':'index')+'.html',html);
}
