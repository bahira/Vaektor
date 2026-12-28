# Ashen Veil · Guide du Colisée

## Jouer

Ouvrir `Ashen_Veil_Arene_4v4.html` dans un navigateur. Le Colisée est la zone d’exploration. Marcher jusqu’à une porte, puis presser **G** ou toucher **Entrer**.

| Porte | Activité |
|---|---|
| Crypte | Trois rencontres. Après les deux premières, la rencontre suivante restaure jusqu’à 30 PV. La dernière rapporte un sceau local. |
| Pacte | Deux épreuves d’orbes avec l’allié IA. Terminer la seconde inscrit un Pacte au compteur du Colisée. |
| Arène | Huit combattants, deux places humaines et deux agents par équipe. L’entraînement confie les places humaines libres aux agents. |

En 4v4, **T** choisit ou parcourt les cibles proches et **Échap** relâche le verrouillage. On peut aussi toucher un adversaire ou utiliser le bouton **Cible**. **C** ou **Couvre-moi** ordonne à un agent disponible d’intercepter un projectile magique pendant deux secondes. Il n’absorbe qu’un projectile et l’ordre se recharge en huit secondes. À la manette, **Y** parcourt les cibles, la croix directionnelle **haut** demande la couverture, **LB** pare à l’arme et **LB + RB** pare au bouclier. Dans un duel, **Exercice de parade** lance un scénario fixe et **Rejouer** le remet à zéro.

La maîtrise épée/arc, les sceaux et les pactes sont conservés dans le navigateur. Le Colisée relie les zones de combat via ses portes.

## Jouer en réseau

Le ZIP contient le jeu, le serveur Node.js et les commandes de vérification. Après extraction, exécuter `node Ashen_Veil_Server.mjs`, puis ouvrir [http://127.0.0.1:8080](http://127.0.0.1:8080). Pour héberger un test sur un réseau local, démarrer avec `HOST=0.0.0.0 node Ashen_Veil_Server.mjs` et partager l’adresse IP locale de la machine hôte, avec le port 8080. Aucun paquet npm à installer. Version testée de Node.js : 24.

- **Salon sur invitation**. L’hôte clique sur **Créer un salon**, partage le code et lance le combat. Un salon peut démarrer avant d’avoir quatre humains. Les agents remplacent les places libres.
- **File réseau**. Elle assemble quatre humains en attribuant les places alternativement aux deux équipes. Le match démarre dès que les quatre places sont prises. La file est commune à l’instance du serveur.
- **Reconnexion**. Rafraîchir le même onglet pour récupérer sa place si le serveur tourne toujours et si la session existe. Un agent prend le relais après la perte du client. Après un redémarrage serveur, les salons en mémoire sont perdus.
- Le serveur calcule déplacements, collisions, dégâts et résultat. Le client envoie ses commandes et reçoit un état environ toutes les 70 ms. Chaque client réseau contrôle une seule place au clavier ou au tactile. Les skins restent sur l’appareil qui les importe.

L’hébergement Internet, la validation multi-appareils en conditions réelles et l’intégration de paiements restent à effectuer. Le tournoi intégré est local et gratuit.

## Skins PNG

Le jeu fournit des modèles téléchargeables. Les personnages d’origine restent les avatars fournis par défaut. Les importations PNG acceptent 700 Kio maximum et utilisent un point d’appui commun au sol. Orienter le personnage vers la droite.

| Image | Disposition |
|---|---|
| 192 × 192 | Une pose fixe |
| 768 × 768 | Quatre colonnes, quatre lignes. Marche épée, actions épée, marche arc, actions arc. |
| 1536 × 768 | Huit colonnes, quatre lignes. Cases 0–1 garde, 2–7 marche, 8–10 préparation, 11–15 frappe et récupération, 16–20 parade, 21–24 esquive, 25–28 sort, 29–31 recul. |

Le gabarit 32 cases réemploie des dessins d’origine et indique où placer des images inédites. Les sprites existants bénéficient de l’inclinaison à l’armé, du mouvement de marche et du recul, calculés pendant le rendu.

## Modifier et vérifier

| Entrée | Responsabilité |
|---|---|
| `worldGates`, `cryptEncounters`, `startPact` | Définition des accès, des rencontres de la Crypte et des épreuves du Pacte. Les portes ont un rayon d’interaction de 52 unités. |
| `stepSquad`, `lockSquadTarget`, `commandCover` | Simulation 4v4, sélection de cible, interception. Les commandes sont interprétées au même pas de 1/60 s. |
| `drawSquadActor`, `drawSquadMarkers`, `playSquadCue` | Animations, indicateurs d’équipe et de cible, sons et vibrations. |
| `Ashen_Veil_Server.mjs` | Salons, file, authentification par jeton de place, reconnexion et simulation. Il charge les fonctions communes depuis le HTML pour éviter une seconde version des règles. Garder les limites des sections importées lors d’une modification. |
| `Ashen_Veil_Verifier.mjs` | Vérification de transitions sur DOM simulé, collisions, cible verrouillée, couverture et déviation, puis requêtes HTTP réelles sur un serveur local. |
| `Ashen_Veil_Equilibrage.mjs` | Comparatif reproductible de profils de combat. Il varie les positions initiales et inverse les côtés. |

Exécuter `node Ashen_Veil_Verifier.mjs` et `node Ashen_Veil_Equilibrage.mjs`. Les tests de Crypte et du Pacte simulent les états de victoire pour vérifier les transitions et la sauvegarde. Les scénarios d’arène exécutent la simulation des actions et des collisions. Pour la validation finale des commandes, refaire le parcours sur un vrai téléphone et des manettes physiques.

## Équilibrage 4v4

Quatre profils, six confrontations, dix graines par confrontation et deux côtés. **120 matchs avant et 120 après**. Les quatre places humaines sont simulées par des politiques simples à 6 Hz, les quatre agents utilisent la politique du jeu. Le tableau compte les victoires du premier profil. Le réglage réduit les dégâts des flèches de 15 % et le temps de recharge de l’Embrasement de 12 % dans le 4v4.

| Confrontation | Avant | Après | Durée simulée moyenne après |
|---|---:|---:|---:|
| Fer – Mixte | 8/20 | 12/20 | 12,5 s |
| Fer – Distance | 7/20 | 6/20 | 30,4 s |
| Fer – Arcanes | 10/20 | 11/20, 1 égalité | 63,9 s |
| Mixte – Distance | 10/20 | 10/20 | 19,3 s |
| Mixte – Arcanes | 13/20 | 12/20 | 43,2 s |
| Distance – Arcanes | 17/20 | 11/20 | 50,0 s |

Le test final prend environ 6,2 s de temps réel dans Node.js pour les 120 simulations, sans rendu Canvas. La composition Distance reste favorisée contre Fer dans ce scénario. Le ressenti humain, les performances du rendu sur téléphone et la latence sur un réseau extérieur restent à mesurer.

## Refonte des sensations de combat

Le 4v4 adoucit le départ et l’arrêt des déplacements. Une impulsion de commande peut attendre jusqu’à 150 ms pour une attaque ou un sort, 110 ms pour l’esquive et 90 ms pour la parade. Le moteur consomme l’impulsion une fois l’action disponible. Les boutons maintenus conservent leur comportement de répétition pour l’attaque, le sort et l’esquive.

Le tracé pointillé au sol signale la portée et l’angle de la frappe en préparation. L’arc bleu marque une déviation à l’arme, le doré un blocage et le vert une interception. Une orbe déviée devient turquoise. La HUD indique les PV des huit combattants, le temps restant et le résultat. L’option de réduction des effets conserve les signaux tactiques et réduit la secousse et les particules.

Après la refonte de la commande, une nouvelle série de 120 matchs simulés donne Fer 9/20 contre Distance, Distance 10/20 contre Arcanes, et Mixte 15/20 contre Arcanes. Les valeurs de dégâts et les temps de recharge restent ceux du réglage précédent. Les simulations n’exécutent pas le rendu.

## Combattants, iPhone et récompenses PvE

Le chevalier et l’archer utilisent 16 dessins originaux au total, soit 8 poses distinctes chacun. Les pieds de chaque pose sont alignés sur un repère commun. Le cycle de marche avance en fonction de la distance parcourue. Les poses de combat se calent sur les phases d’attaque du moteur. Le format de skin personnalisé à 32 cases reste compatible.

Sur tactile, toucher un adversaire le sélectionne. Le bouton d’attaque déclenche la frappe. En joystick flottant, la zone de prise en main se trouve en bas à gauche. Le test automatisé simule la sélection par toucher et le déclenchement immédiat du bouton. L’écran, la fluidité et la prise en main restent à tester sur iPhone physique en duel et en 4v4.

L’agent disponible le plus proche mène la couverture et se place du côté du projectile menaçant lorsqu’il en détecte un. Le test de combat vérifie directement l’interception. Les 120 simulations de compositions demeurent un test automatisé, à compléter en partie humaine. Le passage de 0,88 à 0,83 pour le coefficient de recharge des braises a donné 17 victoires sur 20 à Mixte contre Arcanes, contre 15 auparavant. Le coefficient 0,88 a été conservé.

Un sceau débloque **Veilleur**. Sa parade dure 45 ms de plus et son esquive se recharge 160 ms plus lentement. Un pacte débloque **Avant-garde**. Son esquive dure 18 ms de plus et revient 140 ms plus vite, avec 65 ms de récupération d’attaque supplémentaires. Sélectionner le style avant d’entrer dans la Crypte ou le Pacte. Les déblocages et la sélection sont conservés localement. Les styles PvE sont absents du 4v4.

## Bonus de l’arène et groupe

Ouvrir **File d’arène** dans le Colisée. Choisir le terrain avant l’entraînement 4v4. Le pont restreint le déplacement, les piliers arrêtent les projectiles et les braises annoncent leur impact avant d’infliger des dégâts.

- Le **Défi hebdomadaire** tourne le lundi à 00 h UTC. Le terrain et les équipements sont imposés. Le meilleur temps de victoire et le record de déviations personnelles sont enregistrés sur l’appareil.
- **Affronter mon fantôme** se débloque après un 4v4 d’entraînement manuel terminé avec au moins quatre secondes de commandes enregistrées. J3 imite la proximité, le déplacement et les réactions à partir de ce match. Le modèle et les records restent sur l’appareil.
- **Protéger** permet de viser un coéquipier vivant. **Concentrer ma cible** utilise l’ennemi verrouillé. **Repli allié** éloigne le compagnon du danger immédiat. Les trois ordres partagent huit secondes de recharge. La couverture intercepte au maximum un sort.
- **Déplacement IA** agit quand le joueur ne dirige pas le personnage. **Défense IA** déclenche les parades contre des sorts proches. Attaque et sort restent aux commandes du joueur. Ces assistances sont proposées en entraînement 4v4 hors défi hebdomadaire.
- Les huit secondes finales alimentent le replay 4v4. Le bouton **Exporter en vertical** enregistre une vidéo muette 540 × 960, en MP4 ou WebM selon les capacités du navigateur. La lecture reste disponible si le navigateur ne fournit pas l’encodage vidéo.
- Les insignes s’obtiennent en remportant le défi de la semaine, en terminant un match avec trois déviations personnelles ou en battant le Gardien de jade. Dans la Crypte, une rune au sud-est après la deuxième rencontre donne accès au passage du Gardien.

Pour jouer avec un ami via le kit serveur, le créateur de salon copie une **invitation d’équipe** avant de lancer la partie. Le destinataire ouvre le lien puis clique **Rejoindre**. Le lien réserve le côté du groupe si une place est disponible. La capacité actuelle est de deux humains par équipe. Le site privé hébergé fournit le solo et le 4v4 local. Les invitations nécessitent une URL de serveur accessible aux deux appareils, par exemple le serveur Node du kit sur leur réseau commun.

Exécuter `node Ashen_Veil_Verifier.mjs` pour vérifier les transitions, l’enregistrement du replay, le défi, les terrains, les ordres du compagnon et une invitation d’équipe via le serveur HTTP local.
