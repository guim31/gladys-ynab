# YNAB

Votre budget YNAB dans Gladys : le solde de vos comptes, le montant prêt à affecter et, pour chaque catégorie
du mois, le disponible, le dépensé et l'affecté, lus dans [YNAB](https://www.ynab.com) (You Need A Budget) par
son API officielle.

L'intégration ne fait que lire : elle n'écrit jamais dans YNAB, ne crée aucune transaction. Elle interroge les
serveurs de YNAB par internet avec un jeton d'accès personnel. Non affiliée à YNAB.

Développée sans compte YNAB : vos retours sont les bienvenus. Les tests tournent contre un faux YNAB qui suit
la documentation de l'API.

## Ce que vous obtenez

- Un **appareil budget** : prêt à affecter et âge de l'argent, avec leur historique.
- Un **appareil par compte ouvert** (courant, épargne, carte de crédit, comptes de suivi…) : son solde.
- Un **appareil par catégorie** du mois : disponible, dépensé ce mois-ci, affecté ce mois-ci.
- Un **widget de tableau de bord** : le montant prêt à affecter, le solde de vos comptes et les catégories du
  mois, colorées selon leur disponible.
- Deux **déclencheurs de scène** : une catégorie passe dans le rouge, le montant prêt à affecter devient
  négatif.
- Deux **actions de scène** : lire les soldes, ou le montant prêt à affecter et les catégories, en une phrase à
  envoyer par message ou à faire lire à voix haute.

## Prérequis

- Gladys Assistant 5.1 ou plus récent, avec un accès à internet.
- Un abonnement YNAB (ou la période d'essai) et un jeton d'accès personnel.

## Configuration

### Créer un jeton d'accès personnel

1. Dans YNAB sur le web, ouvrez **Account Settings → Developer Settings** (paramètres du compte, paramètres
   développeur : [app.ynab.com/settings/developer](https://app.ynab.com/settings/developer)).
2. Sous **Personal Access Tokens**, cliquez sur **New Token**, saisissez votre mot de passe et validez.
3. Copiez le jeton affiché : YNAB ne le montre qu'une fois.

Le jeton donne accès à tous vos budgets : gardez-le aussi secret que votre mot de passe. Révoquez-le depuis la
même page pour couper l'accès.

### Réglages

| Réglage                        | Rôle                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------- |
| Jeton d'accès personnel        | Le jeton créé ci-dessus                                                                     |
| Budget                         | Nom du budget à suivre (« plan » dans l'API). Vide : le dernier utilisé, gardé ensuite      |
| Groupes de catégories proposés | Groupes dont les catégories apparaissent dans l'onglet Découverte, séparés par des virgules |
| Fréquence de mise à jour       | 15 (par défaut), 30 ou 60 minutes                                                           |
| Langue des textes              | Noms des fonctionnalités (à leur création) et phrases des scènes                            |

Enregistrez, puis cliquez sur **Tester la connexion** : la réponse donne le budget lu et le nombre de comptes
ouverts et de catégories. Ouvrez ensuite l'onglet **Découverte** et ajoutez les appareils voulus dans Gladys.
**Seuls les appareils ajoutés sont suivis** : leurs états, le widget, les déclencheurs et les actions ne
portent que sur eux.

## Appareils

| Appareil  | Fonctionnalités                                                                           |
| --------- | ----------------------------------------------------------------------------------------- |
| Budget    | Prêt à affecter (négatif quand plus est affecté que vous n'avez), âge de l'argent         |
| Compte    | Solde (négatif pour une carte de crédit ou un prêt)                                       |
| Catégorie | Disponible (négatif quand elle est dans le rouge), dépensé ce mois-ci, affecté ce mois-ci |

Les montants en euros, dollars ou livres portent leur unité ; une autre devise est ajoutée au nom de l'appareil
(`Courses (CHF)`). Les comptes clos, les catégories masquées et la catégorie interne « Inflow: Ready to Assign »
sont écartés. Deux catégories de même nom dans deux groupes reçoivent leur groupe dans le nom. Un
remboursement plus grand que les dépenses du mois rend « Dépensé ce mois-ci » négatif. Le mois est celui du
fuseau horaire de Gladys. Réglage du budget vide : le budget choisi à la première lecture reste celui suivi,
même si vous en modifiez ensuite un autre dans YNAB. Les groupes de catégories ne font que restreindre ce que
propose l'onglet Découverte : une catégorie déjà ajoutée reste suivie.

Pour être prévenu quand un solde passe sous un seuil, utilisez le déclencheur standard de Gladys **« Changement
d'état d'un appareil »** sur le **Solde** du compte, avec la condition « inférieur » : pas besoin d'un
déclencheur de l'intégration.

## Widget du tableau de bord

**Aperçu YNAB** affiche le montant prêt à affecter (vert quand il reste de l'argent à affecter, rouge quand il
est négatif), les comptes ajoutés dans Gladys avec leur solde (rouge s'il est négatif), puis les catégories
ajoutées (8 au plus) avec leur dépensé du mois et leur disponible : rouge dans le rouge, orange à zéro, vert
au-dessus. Touchez une catégorie pour voir ce qui lui est affecté. Le pied donne l'heure de la dernière
lecture. Trois réglages masquent le montant prêt à affecter, les comptes ou les catégories. Les noms sont ceux
donnés dans Gladys.

## Déclencheurs de scène

- **YNAB : catégorie dans le rouge** : le disponible d'une catégorie ajoutée dans Gladys passe sous zéro. Il se
  déclenche une fois à chaque passage dans le rouge ; renflouée, elle peut le déclencher à nouveau. Variables :
  nom de la catégorie, disponible, dépensé ce mois-ci, devise et une phrase toute prête.
- **YNAB : prêt à affecter négatif** : le montant prêt à affecter du budget passe sous zéro (l'appareil budget
  doit être ajouté). Variables : prêt à affecter, devise et une phrase.

Une catégorie déjà dans le rouge à la première lecture est le point de départ et ne déclenche rien. Ce qui a été
vu est gardé dans les données de l'intégration : un redémarrage ne déclenche rien deux fois.

## Actions de scène

- **YNAB : lire les soldes** : le solde de chaque compte ajouté, en une phrase. Sorties : `text`, `count`,
  `total`.
- **YNAB : lire les catégories** : le montant prêt à affecter, puis le disponible et le dépensé de chaque
  catégorie ajoutée. Sorties : `text`, `count`, `overspent_count`, `ready_to_assign`.

Une action relit YNAB quand la dernière lecture est plus ancienne que la fréquence de mise à jour. Tant que
YNAB ne répond pas, elle donne les dernières valeurs lues.

## Exemples de scènes

- **Alerte de dépassement** : déclencheur « catégorie dans le rouge » sur la catégorie des courses ; action :
  envoyer un message avec `{{triggerEvent.data.text}}`.
- **Argent à affecter** : déclencheur « prêt à affecter négatif » ; action : prévenir la famille sur Telegram.
- **Bilan du dimanche soir** : chaque dimanche à 19 h, action « lire les catégories », puis faire lire
  `{{output.text}}` par l'enceinte du salon.

## Vie privée et données

- L'intégration lit YNAB et n'y écrit jamais.
- Le jeton est gardé par Gladys comme tout réglage secret, envoyé seulement à `api.ynab.com` et jamais écrit
  dans les journaux.
- Les journaux ne contiennent jamais de montant ni de nom de budget, de compte ou de catégorie, même en
  niveau debug : seulement des nombres et des identifiants.
- Les noms des comptes et des catégories deviennent des noms d'appareils, que vous pouvez renommer. Les notes
  et les transactions ne sont jamais lues.
- Le volume de données de l'intégration ne garde que les catégories qui étaient dans le rouge (identifiants,
  sans montant).
- YNAB autorise 200 requêtes par heure et par jeton. Une lecture coûte deux requêtes (comptes, mois), la liste
  des budgets est relue toutes les 6 heures : 8 à 9 requêtes par heure à 15 minutes. Les comptes sont lus en
  différentiel : seulement ce qui a changé depuis la dernière lecture.

## Dépannage

| Message                                 | Que faire                                                                               |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| YNAB refuse le jeton                    | Le jeton a été révoqué ou mal copié : créez-en un nouveau                               |
| YNAB refuse l'accès                     | Votre abonnement ou votre essai est terminé : renouvelez-le dans YNAB                   |
| Aucun budget YNAB ne porte le nom donné | Vérifiez le nom du budget dans YNAB, ou laissez le réglage vide                         |
| YNAB limite les requêtes de ce jeton    | Une autre application utilise beaucoup le même jeton : l'intégration attend, puis relit |
| YNAB ne répond pas                      | Vérifiez l'accès à internet de Gladys ; la page d'état de YNAB signale une panne        |
| Un appareil n'a pas de valeur           | Ajoutez-le dans l'onglet Découverte : seuls les appareils ajoutés sont suivis           |

Les journaux de l'intégration (Intégrations → YNAB → journaux) disent ce qui s'est passé ; réglez
`LOG_LEVEL=debug` pour plus de détails.

## Limites

- Lecture seule : aucune transaction ne peut être créée depuis Gladys.
- Un seul budget à la fois (une installation de l'intégration).
- Les valeurs suivent la fréquence de mise à jour : une transaction apparaît dans Gladys à la lecture suivante.
- Développée sans compte YNAB : vos retours sont les bienvenus. Le client suit la spécification OpenAPI de
  l'API de YNAB (version 1.95), et une vraie requête avec un mauvais jeton a été vérifiée contre `api.ynab.com`.
