#!/usr/bin/env node
// Chiffrement des sauvegardes (format age, https://age-encryption.org, compatible avec la CLI `age`).
//
// Le dépôt est PUBLIC : les artefacts GitHub Actions sont téléchargeables par n'importe qui.
// Les sauvegardes sont donc chiffrées pour une clé publique (« recipient », dans
// .github/workflows/backup.yml). Seule la clé privée, gardée hors ligne par l'admin,
// permet de les ouvrir : GitHub n'a jamais de quoi les déchiffrer.
//
//   node scripts/backup-crypt.mjs keygen <fichier-clé-privée>     # affiche la clé publique
//   node scripts/backup-crypt.mjs encrypt <age1...> <entrée> <sortie.age>
//   node scripts/backup-crypt.mjs decrypt <fichier-clé-privée> <entrée.age> <sortie>

import { readFile, writeFile } from 'node:fs/promises'
import * as age from 'age-encryption'

const [command, ...args] = process.argv.slice(2)

function usage() {
  console.error(
    'Usage :\n' +
      '  backup-crypt.mjs keygen <fichier-clé-privée>\n' +
      '  backup-crypt.mjs encrypt <age1...> <entrée> <sortie.age>\n' +
      '  backup-crypt.mjs decrypt <fichier-clé-privée> <entrée.age> <sortie>',
  )
  process.exit(2)
}

if (command === 'keygen' && args.length === 1) {
  const [keyFile] = args
  const identity = await age.generateX25519Identity()
  // wx : ne jamais écraser une clé existante (on perdrait l'accès aux anciennes sauvegardes).
  await writeFile(keyFile, identity + '\n', { flag: 'wx', mode: 0o600 })
  console.log(await age.identityToRecipient(identity))
} else if (command === 'encrypt' && args.length === 3) {
  const [recipient, input, output] = args
  if (!recipient.startsWith('age1')) throw new Error('Clé publique age attendue (age1…)')
  const encrypter = new age.Encrypter()
  encrypter.addRecipient(recipient)
  await writeFile(output, await encrypter.encrypt(await readFile(input)))
} else if (command === 'decrypt' && args.length === 3) {
  const [keyFile, input, output] = args
  const decrypter = new age.Decrypter()
  decrypter.addIdentity((await readFile(keyFile, 'utf8')).trim())
  await writeFile(output, await decrypter.decrypt(await readFile(input)), { mode: 0o600 })
} else {
  usage()
}
