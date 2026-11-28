# Bot Protect

## Installation
1. Node.js 18 ou plus.
2. Ton ID dans `config.json` > `owners`.
3. Le token est dans `config.json` > `token`.
4. Lance `start.bat`.

## Héberger sur Render (gratuit)
Le token n'est PAS dans les fichiers (GitHub le bloque) : il se met sur Render, variable `TOKEN`.
1. GitHub : nouveau dépôt **privé**, « Add file > Upload files », envoie tout le contenu du dossier.
2. render.com : connexion avec GitHub, **New > Blueprint** et choisis le dépôt (le fichier `render.yaml` règle tout).
   Ou **New > Web Service** : Build `npm install`, Start `node index.js`, Instance Free.
3. Dans Render > ton service > **Environment** : ajoute `TOKEN` = le token de ton bot, puis Save.
4. Attends 2-3 minutes : le bot se connecte.

Ce qui est géré tout seul pour Render :
- **Pas de mise en veille** : le bot visite sa propre adresse toutes les 10 minutes.
- **Pas de perte de données** : le bot sauvegarde ses données (panel, XP, quêtes, tickets...) toutes les
  5 minutes dans un salon privé `#bot-backup` qu'il crée lui-même (caché aux membres), et les
  récupère tout seul au redémarrage. Ne supprime pas ce salon. Le bot a besoin de « Gérer les salons ».

## Commandes (préfixe !)
- `!panel` : panel de protection (owners uniquement)
- `!mute @membre/ID [raison]` : panel 10 min / 30 min (disparaît après 10 s)
- `!unmute @membre/ID`
- `!ban @membre/ID [raison]` : panel 10 min / 30 min / définitif
- `!unban ID`
- `!kick @membre/ID [raison]`
- `!niveau [@membre]` : carte du pass (image)
- `!invites [@membre]` : nombre d'invitations
- `!stat` : infos du serveur (photo, membres, boosts...) pour tout le monde
- `!statmembres [ID catégorie] nom` : salon vocal « nom : 153 » mis à jour en direct
  (aussi `!statbots`, `!statboosts`)
- `!gstart durée gagnants prix` : giveaway (ex : `!gstart 1h 1 Nitro`)
- `!gend [ID]` / `!greroll [ID]` : finir ou reroll un giveaway
- `!join [ID vocal]` / `!leave` : le bot rejoint un vocal (casque coupé) et y reste, même après un redémarrage
- `!lock` / `!unlock` : bloquer ou débloquer le salon
- `!re` : recréer le salon à l'identique (vide)
- `!rank @rôle @membre` / `!unrank @rôle @membre` : donner ou retirer un rôle
- `!clear all` : vide tout le salon
- `!clear` (100 messages), `!clear nombre` ou `!clear nombre @membre` : supprime des messages (1 à 500)
- `!ticket` : envoie le panel d'ouverture des tickets (owners)
- `!dmall message` : MP à tous les membres, panel « Avec mention / Sans mention » (owners)
- `!dmall stop` : arrête un DM all en cours
- `!clearmp` : efface tous les MP envoyés par le bot à tous les membres
- `!dm @membre/ID message` : MP à un membre (owners)
- `!msg message` : fait parler le bot (owners)
- `!bienvenue message` / `!bienvenue titre texte` / `!bienvenue test` : message de bienvenue
- `!help` : n'affiche que les commandes auxquelles la personne a accès

Dans les messages (bienvenue, dmall, dm, msg) : `{user}` `{username}` `{server}` `{count}`
et les emojis du serveur en écrivant `:nom:` (animés compris).

## Panel (!panel)
Tout se règle dans le !panel. Chaque page explique en haut à quoi elle sert.
Pour changer de page : le menu « Aller à une page » ou les flèches.

Pages : Accueil, Protection des messages, Protection des rôles et salons, Anti-raid,
Réglages, Statut du bot (statut, fake stream, nom, photo), Rôles automatiques, Pass de saison, Rôle statut, Salons stats, Bienvenue, Message de boost,
Tickets, Giveaways, Annonces et DM all, Owners, Whitelist, Permissions, Limites de rank.

Limites de rank : pour chaque rôle staff, le nombre de rôles qu'il peut donner par heure.
S'il dépasse (!rank ou à la main), le bot retire les rôles donnés et lui enlève ses rôles staff.

Les seuils (spam, mentions, rôles, bans) se changent dans `config.json` > `limits`.

## Limites staff (derank automatique)
Page « Limites staff » du panel : choisis un rôle, puis « Régler les limites » (par heure) :
salons supprimés, salons créés, rôles supprimés, bans, kicks. 0 = interdit.
Au-delà, le bot retire ses rôles staff et annule l'action (salon/rôle recréé, ban annulé).

## Membres de base
Les membres sans rôle staff n'ont accès qu'à `!niveau`. Un rôle devient « staff » dès qu'il a au moins
une commande dans la page Permissions.

Le texte en bas de chaque embed se change dans `config.json` > `footer`.

## Messages (DM all, dm, msg, annonces)
Le message est envoyé exactement comme tu l'écris : retours à la ligne, espaces, **gras**, *italique*,
liens, emojis du serveur (:nom:). Les images et fichiers joints à la commande sont envoyés aussi.
Un lien d'image (.png .jpg .gif .webp) dans le texte s'affiche en image.

## Giveaways
Bouton « Participer » avec l'emoji giveaway, bouton « Voir les conditions ».
Conditions possibles : un rôle, un texte dans le statut (ex : /seoul), un nombre d'invitations.
Les invitations comptent les utilisations des liens créés par la personne (le bot doit avoir « Gérer le serveur »).
Si « Conditions : ON », il faut les remplir pour participer ET au moment du tirage.

## Rôle statut
Donne un rôle à ceux qui ont un texte (ex : /seoul) dans leur statut, et le retire s'ils l'enlèvent.

Les emojis (giveaway et dossier du panel) se changent dans `config.json` > `emojis`.
Le bot doit être sur le serveur où ces emojis ont été ajoutés pour pouvoir les afficher.

## Pass de saison (page « Pass de saison » du panel)
- LVL 1 au début, jusqu'au LVL 1000 = LVL MAX.
- XP : 8 à 14 par message (1 par minute), 5 par minute en vocal (à 2 ou plus), quêtes de 10 à 500 XP.
  LVL 100 ≈ 26 000 XP, LVL MAX (1000) ≈ 1,6 million d'XP.
- Pas d annonce de niveau (ni MP ni salon) : le niveau se voit avec le bouton « Mon pass ».
- Rôles : « Créer les rôles LVL » crée LVL 100, 200, 300, 400, 500, 600, 700, 800, 900 et LVL MAX (1000)
  et supprime les anciens rôles LVL 1 à 90.
  Chaque membre garde seulement son rôle LVL le plus haut.
- Quêtes automatiques : chaque membre clique sur « Lancer ma quête » (panel `!quete`) et reçoit en MP
  une quête tirée au hasard parmi plus de 500 (messages, longs messages, réponses, réactions, images,
  vocal, caméra, stream, invitations, jours actifs).
  Facile, moyen ou dur selon l'effort ; XP et durée selon la quête (5 jours max, ex : 10 h de vocal = 5 j).
  Une seule quête à la fois, toujours envoyée en MP. Bouton « Changer de quête » : 3 fois max par quête
  (le compteur revient à 3 quand la quête est finie ou annulée). Quête pas finie à temps = annulée.
  Pour la suivante, le membre reclique sur « Lancer ma quête ». Le bot vérifie tout seul toutes les 2 minutes.
- Images : faites avec les fonds dans `assets/backgrounds` (1.png à 5.png, tu peux les remplacer).
- `!niveau` : ta carte du pass · `!pass` : poser le panel du pass · `!quete` : panel « Lancer ma quête / Mon pass » · `!classement` : classement (tout le monde) · `!top` : classement (staff) · `!xp @membre 500` · `!setlvl @membre 50` · `!resetlvl @membre`
- Panel, page « Quêtes » : choisis un membre, puis « Donner / retirer de l'XP », « Mettre un niveau » ou « Remettre à 0 ».

## Autorole
Les rôles sont donnés aux nouveaux membres ET à tous les membres actuels qui ne les ont pas.

Page « Annonces et DM all » : « Effacer tous les MP du bot » supprime tous les messages privés envoyés par le bot aux membres.

## Remises à zéro
Page « Quêtes » du panel : « Reset les quêtes de tout le monde » et « Reset l'XP de tout le monde » (avec confirmation).

## Images animées des quêtes (MP)
Le MP d'une quête est un GIF animé : un GIF de `assets/quests` en fond (au hasard),
avec la quête, la barre de progression et l'XP dessinées par-dessus.
Pour avoir l'animation : mets tes vrais fichiers .gif dans `assets/quests`,
ou colle des liens de GIF dans `config.json` > `questGifs` (ex : liens Discord ou Tenor en .gif).

## Classement automatique (GIF animé)
Page « Pass de saison » du panel : choisis un salon, puis « Classement auto : ON ».
Le bot poste le classement (podium + top 10) en GIF animé et modifie ce même message toutes les minutes (seulement si le classement a changé).
Fond du classement : `assets/backgrounds/classement.png`. Pour l'animation, mets le vrai GIF à côté sous le nom `classement.gif`. Sans GIF, le fond fixe est animé
(léger zoom + braises qui montent). `!classement` envoie aussi la version animée.
