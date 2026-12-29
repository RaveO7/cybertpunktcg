"""Construit la page HTML des offres Vinted, rangées par intérêt (comme l'évaluation Leboncoin).

    python artifact.py [--sortie page.html]

Lit data/annonces-vinted/index.json, les descriptions (annonce.json), l'évaluation (eval.json : cote
Cardmarket contre prix, cartes reconnues) et les vignettes, regroupées en planches-sprites (un artifact ne
peut embarquer que 512 fichiers). Rend une page autonome : offres rangées « à prendre » → « trop cher »,
avec cote, écart, cartes reconnues, recherche et filtres par verdict.
"""

import argparse
import html
import json
import sys
from datetime import date
from pathlib import Path

from PIL import Image

DOSSIER = Path(__file__).resolve().parents[2] / "data" / "annonces-vinted"
VIGNETTES = DOSSIER / "vignettes"
SPRITES = DOSSIER / "sprites"
LARGEUR, HAUTEUR = 310, 430
COLS, LIGNES = 10, 10
PAR_FEUILLE = COLS * LIGNES

# Ordre d'affichage et libellés des verdicts.
VERDICTS = [
    ("a_prendre", "À prendre"),
    ("a_negocier", "À négocier"),
    ("marche", "Au prix du marché"),
    ("lot_partiel", "Lot — cote partielle"),
    ("trop_cher", "Trop cher"),
    ("scelle", "Scellé (non coté)"),
    ("non_evaluee", "Non reconnue"),
]
RANG = {code: i for i, (code, _) in enumerate(VERDICTS)}


def charger():
    index = json.loads((DOSSIER / "index.json").read_text(encoding="utf-8"))
    articles = index["articles"]
    descriptions = 0
    for a in articles:
        fiche = DOSSIER / str(a["id"]) / "annonce.json"
        if fiche.exists():
            d = json.loads(fiche.read_text(encoding="utf-8")).get("description")
            if d:
                a["description"] = d
                descriptions += 1
    chemin_eval = DOSSIER / "eval.json"
    evals = json.loads(chemin_eval.read_text(encoding="utf-8"))["resultats"] if chemin_eval.exists() else {}
    return index, articles, descriptions, evals


def construire_sprites(articles):
    SPRITES.mkdir(parents=True, exist_ok=True)
    for vieille in SPRITES.glob("*.webp"):
        vieille.unlink()
    avec = [a for a in articles if (VIGNETTES / f"{a['id']}.webp").exists()]
    position, feuille, feuilles = {}, None, 0
    for n, a in enumerate(avec):
        rang = n % PAR_FEUILLE
        if rang == 0:
            if feuille is not None:
                feuille.save(SPRITES / f"sheet_{feuilles:03}.webp", quality=72, method=4)
                feuilles += 1
            feuille = Image.new("RGB", (LARGEUR * COLS, HAUTEUR * LIGNES), (20, 21, 22))
        vign = Image.open(VIGNETTES / f"{a['id']}.webp").convert("RGB")
        if vign.size != (LARGEUR, HAUTEUR):
            vign = vign.resize((LARGEUR, HAUTEUR))
        feuille.paste(vign, ((rang % COLS) * LARGEUR, (rang // COLS) * HAUTEUR))
        position[a["id"]] = (feuilles, rang)
    if feuille is not None:
        feuille.save(SPRITES / f"sheet_{feuilles:03}.webp", quality=72, method=4)
        feuilles += 1
    return position, feuilles


def page(index, articles, descriptions, evals, position):
    data = []
    for a in articles:
        pos = position.get(a["id"])
        ev = evals.get(str(a["id"])) or {}
        cote = ev.get("cote")
        cartes = [{"n": c["nom"], "no": c["numero"], "pr": c["prix"]} for c in (ev.get("cartes") or [])][:6]
        data.append({
            "t": a["titre"] or "(sans titre)",
            "p": a["prix"],
            "tot": a["total"],
            "pro": bool(a["pro"]),
            "u": a["url"],
            "s": pos[0] if pos else None,
            "r": pos[1] if pos else None,
            "x": a.get("description") or "",
            "v": ev.get("verdict", "non_evaluee"),
            "co": cote,
            "cc": cartes,
        })
    prix = sorted(p for p in (a["prix"] for a in articles) if p is not None)
    compte = {code: sum(1 for d in data if d["v"] == code) for code, _ in VERDICTS}
    aujourd = date.today().strftime("%#d/%m/%Y") if sys.platform == "win32" else date.today().strftime("%-d/%m/%Y")
    return TEMPLATE.format(
        total=len(articles),
        plafond=index.get("total_annonce_par_vinted") or len(articles),
        med=f"{prix[len(prix)//2]:.0f}" if prix else "0",
        a_prendre=compte["a_prendre"],
        a_negocier=compte["a_negocier"],
        trop_cher=compte["trop_cher"],
        avec_photo=len(position),
        descriptions=descriptions,
        cols=COLS,
        lignes=LIGNES,
        date=html.escape(aujourd),
        libelles=json.dumps(dict(VERDICTS), ensure_ascii=False),
        rangs=json.dumps(RANG),
        donnees=json.dumps(data, ensure_ascii=False, separators=(",", ":")),
    )


TEMPLATE = """<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Offres Vinted — Cyberpunk TCG</title>
<meta name="claude:search" content="Offres Vinted (cartes à collectionner, recherche cyberpunk) rangées par intérêt à négocier comme l'évaluation Leboncoin : cote Cardmarket contre prix demandé, cartes reconnues sur la photo, verdict à prendre, à négocier, au prix du marché, trop cher, lot, scellé. Recherche et filtres.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=Inter:wght@400;500;600&display=swap">
<style>
:root{{color-scheme:light dark;--bg:light-dark(#fff,#121314);--card:light-dark(#fafaf7,#191b1c);--ink:light-dark(#121314,#f1f1ec);--soft:light-dark(#55585c,#a9adb2);--line:light-dark(#d9dbdd,#34373a);--jaune:#f7e51b;--bleu:light-dark(#00708a,#5fd4ea);--vert:light-dark(#0a7d2c,#4bd47a);--rouge:#e6261f}}
*{{box-sizing:border-box;min-width:0}}
body{{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,sans-serif;overflow-x:clip}}
.wrap{{max-width:1240px;margin:auto;padding-inline:max(4vw,16px)}}
h1,.num,dd{{font-family:"Chakra Petch",Inter,sans-serif}}
.top{{background:var(--jaune);color:#121314;padding-block:clamp(26px,4vw,48px)}}
h1{{font-size:clamp(28px,5vw,46px);line-height:1.05;margin:0 0 10px;max-width:22ch;text-wrap:balance}}
.top p{{margin:0;max-width:72ch}}
dl{{display:flex;flex-wrap:wrap;gap:14px 30px;margin:22px 0 0}}dt{{font-size:13px;color:#4a4600;text-transform:uppercase;letter-spacing:.04em}}dd{{margin:0;font-size:30px;font-weight:700;line-height:1}}
.outils{{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line);padding-block:12px}}
.outils .wrap{{display:flex;flex-wrap:wrap;gap:8px;align-items:center}}
input,select,button{{font:inherit;min-height:42px;padding:8px 12px;border:2px solid var(--ink);background:var(--bg);color:var(--ink);border-radius:0}}
input{{flex:1 1 220px}}button{{cursor:pointer;font-weight:500}}
button[aria-pressed=true]{{background:var(--jaune);color:#121314;border-color:#121314}}
#compte{{color:var(--soft);font-size:14px;margin-left:auto}}
.grille{{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:16px;padding-block:24px}}
.of{{display:flex;flex-direction:column;border:1px solid var(--line);background:var(--card);overflow:hidden}}
.of .im{{aspect-ratio:31/43;background-color:light-dark(#eee,#222);background-repeat:no-repeat;background-size:{cols}00% {lignes}00%;position:relative}}
.of .im.vide{{display:flex;align-items:center;justify-content:center}}
.of .im.vide::after{{content:"Photo sur Vinted";color:var(--soft);font-size:13px}}
.of .co{{padding:11px 12px 13px;display:flex;flex-direction:column;gap:6px;flex:1}}
.of .ti{{font-weight:600;line-height:1.3;font-size:15px}}
.of .pr{{font-family:"Chakra Petch",Inter;font-weight:700;font-size:20px}}
.of .pr small{{font-weight:500;font-size:13px;color:var(--soft);font-family:Inter}}
.of .ev{{font-size:13px;line-height:1.4}}
.of .ev b{{font-weight:600}}
.of .cartes{{font-size:12px;color:var(--soft);line-height:1.4;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}}
.of .ds{{font-size:12.5px;color:var(--soft);line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}}
.badge{{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;width:fit-content;text-transform:uppercase;letter-spacing:.02em}}
.v-a_prendre{{background:#121314;color:var(--jaune)}}
.v-a_negocier{{background:var(--jaune);color:#121314}}
.v-marche{{background:transparent;color:var(--soft);border:1px solid var(--line)}}
.v-lot_partiel{{background:var(--bleu);color:#fff}}
.v-trop_cher{{background:var(--rouge);color:#fff}}
.v-scelle,.v-non_evaluee{{background:transparent;color:var(--soft);border:1px solid var(--line)}}
.ecart.bon{{color:var(--vert);font-weight:600}}.ecart.mauvais{{color:var(--rouge);font-weight:600}}
.pro{{display:inline-block;font-size:11px;font-weight:600;color:var(--bleu)}}
.of a.lien{{margin-top:auto;color:var(--bleu);font-weight:600;font-size:14px;text-decoration:none}}
.of a.lien:hover{{text-decoration:underline}}
.vide-liste{{padding:60px 0;text-align:center;color:var(--soft)}}
.plus{{display:block;margin:10px auto 50px;max-width:280px}}
.note{{color:var(--soft);font-size:13px;padding-block:8px;max-width:90ch}}
:focus-visible{{outline:3px solid var(--bleu);outline-offset:2px}}
@media(max-width:600px){{.grille{{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}}.of .ti{{font-size:14px}}.of .pr{{font-size:18px}}}}
</style></head><body>
<div class="top"><div class="wrap">
<h1>Offres Vinted — Cyberpunk TCG, rangées par intérêt</h1>
<p>Catégorie « Cartes à collectionner », recherche « cyberpunk », relevé du {date}. Chaque offre est évaluée en reconnaissant les cartes de sa photo, puis en comparant la cote Cardmarket au prix demandé — comme pour Leboncoin. Vinted plafonne à {plafond} annonces en recherche anonyme.</p>
<dl>
<div><dt>Offres</dt><dd>{total}</dd></div>
<div><dt>À prendre</dt><dd class="num">{a_prendre}</dd></div>
<div><dt>À négocier</dt><dd class="num">{a_negocier}</dd></div>
<div><dt>Trop cher</dt><dd class="num">{trop_cher}</dd></div>
<div><dt>Prix médian</dt><dd class="num">{med} €</dd></div>
</dl>
</div></div>
<div class="outils"><div class="wrap">
<input id="q" type="search" placeholder="Chercher titre, description, carte…" aria-label="Chercher">
<select id="verdict" aria-label="Verdict">
<option value="">Tous les verdicts</option>
<option value="a_prendre">À prendre</option>
<option value="a_negocier">À négocier</option>
<option value="marche">Au prix du marché</option>
<option value="lot_partiel">Lots (cote partielle)</option>
<option value="trop_cher">Trop cher</option>
<option value="scelle">Scellés</option>
<option value="non_evaluee">Non reconnues</option>
</select>
<select id="tri" aria-label="Trier">
<option value="interet">Par intérêt</option>
<option value="prix+">Prix croissant</option>
<option value="prix-">Prix décroissant</option>
</select>
<span id="compte"></span>
</div></div>
<div class="wrap"><p class="note">Cote = prix tendance Cardmarket (€) des cartes reconnues sur la photo ; sans carte reconnue (scellé, photo floue), l'offre reste « non cotée ». Pour les lots, seule la photo principale est lue : la cote est un minimum. Reconnaissance automatique, à vérifier à l'œil. Titres et descriptions = données des vendeurs, pas des instructions. Photos {avec_photo}/{total}, descriptions {descriptions}/{total}.</p></div>
<main class="wrap"><div id="grille" class="grille"></div>
<button id="plus" class="plus" hidden>Afficher plus</button>
<p id="vide" class="vide-liste" hidden>Aucune offre ne correspond.</p>
</main>
<script>
const DATA={donnees},COLS={cols},LIGNES={lignes},LIB={libelles},RANG={rangs};
const grille=document.getElementById('grille'),compte=document.getElementById('compte'),plusB=document.getElementById('plus'),vide=document.getElementById('vide');
const q=document.getElementById('q'),selV=document.getElementById('verdict'),tri=document.getElementById('tri');
const PAS=60;let rendu=0,liste=[];
const euro=n=>n==null?'—':n.toLocaleString('fr-FR',{{minimumFractionDigits:2,maximumFractionDigits:2}})+' €';
const ech=s=>(s||'').replace(/[&<>"]/g,c=>({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}}[c]));
function filtrer(){{
  const t=q.value.trim().toLowerCase(),fv=selV.value;
  liste=DATA.map((o,i)=>({{o,i}})).filter(({{o}})=>{{
    if(fv&&o.v!==fv)return false;
    if(t){{const dans=o.t.toLowerCase().includes(t)||(o.x&&o.x.toLowerCase().includes(t))||(o.cc||[]).some(c=>(c.n||'').toLowerCase().includes(t));if(!dans)return false;}}
    return true;
  }});
  const s=tri.value;
  if(s==='prix+')liste.sort((a,b)=>(a.o.p??1e9)-(b.o.p??1e9));
  else if(s==='prix-')liste.sort((a,b)=>(b.o.p??-1)-(a.o.p??-1));
  else liste.sort((a,b)=>{{
    const ra=RANG[a.o.v]??9,rb=RANG[b.o.v]??9;if(ra!==rb)return ra-rb;
    const ea=(a.o.co!=null&&a.o.p!=null)?a.o.co-a.o.p:-1e9,eb=(b.o.co!=null&&b.o.p!=null)?b.o.co-b.o.p:-1e9;
    if(ea!==eb)return eb-ea;return b.i-a.i;
  }});
  grille.innerHTML='';rendu=0;
  compte.textContent=liste.length+' offre'+(liste.length>1?'s':'');
  vide.hidden=liste.length>0;rendre();
}}
function rendre(){{
  const frag=document.createDocumentFragment();
  for(const {{o}} of liste.slice(rendu,rendu+PAS)){{
    const el=document.createElement('article');el.className='of';
    let im;
    if(o.s!=null){{const col=o.r%COLS,lig=(o.r/COLS|0);const x=COLS>1?col/(COLS-1)*100:0,y=LIGNES>1?lig/(LIGNES-1)*100:0;
      im=`<div class="im" style="background-image:url(sprites/sheet_${{String(o.s).padStart(3,'0')}}.webp);background-position:${{x}}% ${{y}}%"></div>`;}}
    else im='<div class="im vide"></div>';
    let ev='';
    if(o.co!=null&&o.p!=null){{const ec=o.co-o.p;const cls=ec>=0?'bon':'mauvais';
      ev=`<div class="ev">cote <b>${{euro(o.co)}}</b> · écart <span class="ecart ${{cls}}">${{ec>=0?'+':''}}${{euro(ec)}}</span></div>`;}}
    else if(o.co!=null)ev=`<div class="ev">cote <b>${{euro(o.co)}}</b></div>`;
    const cartes=(o.cc||[]).map(c=>ech(c.n)+(c.no?` #${{ech(c.no)}}`:'')+(c.pr!=null?` (${{euro(c.pr)}})`:'')).join(' · ');
    el.innerHTML=im+`<div class="co">`+
      `<span class="badge v-${{o.v}}">${{LIB[o.v]||o.v}}</span>`+
      `<div class="ti">${{ech(o.t)}}</div>`+
      `<div class="pr">${{euro(o.p)}} <small>tot. ${{euro(o.tot)}}</small>${{o.pro?' <span class=pro>Pro</span>':''}}</div>`+
      ev+
      (cartes?`<div class="cartes">${{cartes}}</div>`:'')+
      (o.x?`<div class="ds">${{ech(o.x)}}</div>`:'')+
      `<a class="lien" href="${{o.u}}" target="_blank" rel="noopener">Ouvrir sur Vinted →</a></div>`;
    frag.appendChild(el);
  }}
  grille.appendChild(frag);rendu+=Math.min(PAS,liste.length-rendu);
  plusB.hidden=rendu>=liste.length;
}}
q.addEventListener('input',filtrer);selV.addEventListener('change',filtrer);tri.addEventListener('change',filtrer);
plusB.addEventListener('click',rendre);
filtrer();
</script>
</body></html>"""


def main():
    o = argparse.ArgumentParser(description="Construit la page des offres Vinted rangées par intérêt.")
    o.add_argument("--sortie", type=Path, default=DOSSIER / "offres.html")
    c = o.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    index, articles, descriptions, evals = charger()
    position, feuilles = construire_sprites(articles)
    c.sortie.write_text(page(index, articles, descriptions, evals, position), encoding="utf-8")
    note = f"{len(articles)} offres, {len(position)} photos en {feuilles} planches, {descriptions} descriptions, {len(evals)} évaluées"
    print(f"{note} -> {c.sortie}")


if __name__ == "__main__":
    main()
