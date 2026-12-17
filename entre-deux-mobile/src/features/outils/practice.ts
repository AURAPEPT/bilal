/**
 * « Entraîne-toi » (Outils) : 12 questions d'entretien classiques, en cartes à retourner.
 * Recto : la question, telle qu'un recruteur la pose (au vouvoiement). Verso : une piste de
 * réponse (au tutoiement) et un exemple court (à la première personne).
 *
 * Ce sont des conseils de bon sens, rédigés pour l'appli : aucune statistique, aucune règle de
 * droit, aucun chiffre présenté comme un fait (vérifié par __tests__/practice.test.ts).
 */

export type PracticeQuestion = {
  id: string
  question: string
  /** Piste de réponse. */
  hint: string
  /** Exemple de réponse, court, à adapter. */
  example: string
}

export const PRACTICE_QUESTIONS: readonly PracticeQuestion[] = [
  {
    id: 'presentation',
    question: '« Présentez-vous. »',
    hint: 'Deux minutes, dans l’ordre : qui tu es, ce que tu as fait (formation, stages, jobs), ce que tu cherches et pourquoi ce poste. Pas besoin de raconter toute ta vie.',
    example: '« J’ai fait un bac pro commerce, puis des missions d’intérim en logistique. J’aime le contact client et le travail en équipe : c’est ce que je viens chercher chez vous. »',
  },
  {
    id: 'pourquoi-poste',
    question: '« Pourquoi ce poste ? »',
    hint: 'Relie ce que demande l’annonce à ce que tu sais faire, ou à ce que tu as envie d’apprendre. Un ou deux éléments précis suffisent.',
    example: '« L’annonce parle d’accueil et d’encaissement : je l’ai fait pendant deux étés au camping, et ça m’a plu. »',
  },
  {
    id: 'entreprise',
    question: '« Que savez-vous de notre entreprise ? »',
    hint: 'Renseigne-toi avant : ce qu’elle fait, ses clients, ses produits, une actu récente. Montre que tu as cherché, sans réciter.',
    example: '« Vous fabriquez tout sur place, et j’ai vu que vous aviez ouvert une deuxième boutique en ville. »',
  },
  {
    id: 'qualites',
    question: '« Quelles sont vos qualités ? »',
    hint: 'Choisis deux ou trois qualités utiles pour ce poste, et donne pour chacune un exemple concret. Un exemple convainc plus qu’un adjectif.',
    example: '« Je suis fiable : en intérim, je n’ai jamais manqué une prise de poste, même à l’aube. »',
  },
  {
    id: 'defaut',
    question: '« Quel est votre principal défaut ? »',
    hint: 'Un vrai défaut, pas bloquant pour le poste, et ce que tu fais pour t’améliorer. Évite le faux défaut du genre « je suis trop perfectionniste ».',
    example: '« J’ai du mal à dire non. Maintenant, je note mes tâches pour ne pas en prendre trop en même temps. »',
  },
  {
    id: 'difficulte',
    question: '« Parlez-moi d’une difficulté que vous avez surmontée. »',
    hint: 'Raconte en trois temps : la situation, ce que tu as fait, le résultat. Un exemple tiré d’un job, des études, du sport ou de la vie perso marche aussi.',
    example: '« En plein rush, le terminal de paiement a planté. J’ai prévenu mon responsable, orienté les clients vers l’autre caisse, et tout le monde a été servi. »',
  },
  {
    id: 'pourquoi-vous',
    question: '« Pourquoi devrions-nous vous choisir ? »',
    hint: 'Résume en deux phrases ce que tu apportes : une compétence, une qualité, et ta motivation pour ce poste-là.',
    example: '« Je connais déjà le travail en entrepôt, je suis disponible tout de suite et j’ai envie de m’installer dans une équipe. »',
  },
  {
    id: 'periode-sans-emploi',
    question: '« Qu’avez-vous fait depuis votre dernière expérience ? »',
    hint: 'Reste honnête et calme : chercher du travail, ça prend du temps, ce n’est pas une faute. Parle de ce que tu as fait pendant ce temps : formation, bénévolat, aide à la famille, projet perso.',
    example: '« J’ai cherché activement, j’ai passé mon permis et j’ai donné un coup de main à l’association de mon quartier. »',
  },
  {
    id: 'equipe',
    question: '« Comment travaillez-vous en équipe ? »',
    hint: 'Donne un exemple où tu as aidé un collègue, partagé une tâche ou réglé un désaccord calmement.',
    example: '« Au fast-food, quand la cuisine était débordée, j’allais aider dès que la salle était calme. »',
  },
  {
    id: 'stress',
    question: '« Comment gérez-vous le stress ? »',
    hint: 'Montre que tu as une méthode : faire une liste, traiter une chose à la fois, demander de l’aide au bon moment. Un exemple vaut mieux qu’une promesse.',
    example: '« Je note ce qui est urgent, je m’occupe d’une chose à la fois, et je préviens tout de suite si je n’y arrive pas. »',
  },
  {
    id: 'disponibilites',
    question: '« Quelles sont vos disponibilités ? »',
    hint: 'Sois clair·e et honnête : quand tu peux commencer, tes horaires possibles, tes contraintes (transports, enfants). Mieux vaut le dire maintenant qu’après.',
    example: '« Je peux commencer lundi. Je suis disponible en semaine et le samedi ; le soir, je dépends du dernier bus. »',
  },
  {
    id: 'questions',
    question: '« Avez-vous des questions ? »',
    hint: 'Oui, toujours ! Prépare deux ou trois questions : le quotidien du poste, l’équipe, la suite du recrutement. Ça montre ton intérêt.',
    example: '« À quoi ressemble une journée type ? Et quand pensez-vous donner une réponse ? »',
  },
]
