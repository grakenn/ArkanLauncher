<div align="center">

# ✦ ARKAN LAUNCHER

### Seu espaço para jogar começa aqui.

Um launcher independente de Minecraft em desenvolvimento, com foco em uma experiência desktop moderna, identidade própria e autenticação segura.

![Em desenvolvimento](https://img.shields.io/badge/status-em%20desenvolvimento-8B5CF6?style=for-the-badge)
![Electron](https://img.shields.io/badge/Electron-desktop-20232A?style=for-the-badge&logo=electron)
![React](https://img.shields.io/badge/React-interface-149ECA?style=for-the-badge&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-tipos%20seguros-3178C6?style=for-the-badge&logo=typescript)

</div>

---

## Sobre o projeto

O **ArkanLauncher** é um projeto independente que pretende reunir o acesso a contas e, futuramente, o gerenciamento de perfis e instalações do Minecraft em um aplicativo desktop.

O launcher está em fase de desenvolvimento. A integração de autenticação Microsoft já foi construída, mas o acesso do aplicativo aos serviços do Minecraft aguarda autorização. **O fluxo completo ainda não foi confirmado com uma conta que possua Minecraft Java.**

## Estado das funcionalidades

| Área | Situação |
| --- | --- |
| Aplicativo desktop com Electron, React e TypeScript | Base implementada |
| Interface e navegação do launcher | Implementadas |
| Login Microsoft por código de dispositivo no navegador | Integrado; acesso ao Minecraft pendente de autorização |
| Contas e perfis Java | Estrutura implementada; validação real pendente |
| Verificação de posse de Minecraft Java | Implementada no fluxo; ainda não validada ao vivo |
| Instalação, atualização e inicialização do Minecraft | Ainda não disponível |
| Gerenciamento de mods e modpacks | Ainda não disponível |
| Login com Minecraft Bedrock | Ainda não disponível |
| Testes em Windows, Linux e macOS | Ainda não concluídos em todas as plataformas |

> **Importante:** o ArkanLauncher ainda não instala nem inicia o Minecraft. Uma interface pronta ou uma base de autenticação implementada não significa que essas funções estejam disponíveis.

## Segurança

- O login usa o fluxo de código de dispositivo da Microsoft, concluído no navegador padrão. O launcher não solicita senha dentro do aplicativo.
- Tokens são tratados no processo principal do Electron e não são enviados à interface.
- O cache de autenticação é protegido pelo armazenamento seguro do sistema operacional. Se a criptografia segura não estiver disponível, o login falha em vez de salvar tokens em texto simples.
- A conta só pode ser considerada elegível depois da verificação oficial de posse do Minecraft Java.
- O Client ID do aplicativo ainda aguarda autorização para acessar os serviços do Minecraft. Até a aprovação e um teste real, o login não deve ser anunciado como funcional.

Nunca compartilhe senhas, tokens ou códigos de autenticação. O ArkanLauncher é independente e não é afiliado, endossado ou mantido pela Microsoft ou pela Mojang Studios.

## Tecnologias

**Electron** · **React** · **TypeScript** · **Vite** · **MSAL Node**

## Executar em desenvolvimento

### Requisitos

- Node.js 20.19+ ou 22.12+
- npm
- Windows, macOS ou Linux para desenvolvimento; valide o comportamento em cada plataforma antes de distribuir

### Instalação e comandos

```sh
npm install
npm run dev
```

Verificações locais:

```sh
npm run typecheck
npm test
npm run build
```

Para habilitar a tentativa de login, copie `.env.example` para `.env` e preencha `ARKAN_MICROSOFT_CLIENT_ID` com o Client ID público do aplicativo registrado por você. No PowerShell:

```powershell
Copy-Item .env.example .env
```

No macOS/Linux:

```sh
cp .env.example .env
```

Reinicie o processo de desenvolvimento depois de alterar o `.env`. O Client ID é identificador público, não é um segredo. **Não adicione client secret, senha ou token ao arquivo.** O `.env` está no `.gitignore`; mantenha-o fora do GitHub.

## Configuração do aplicativo Microsoft

Para desenvolvimento, o responsável pelo launcher precisa registrar um aplicativo próprio no [Microsoft Entra](https://entra.microsoft.com):

1. Crie um registro de aplicativo que aceite contas Microsoft pessoais.
2. Copie o **Application (client) ID** para `ARKAN_MICROSOFT_CLIENT_ID` no `.env` local. Não use o Object ID.
3. Configure o aplicativo como cliente público e habilite **Allow public client flows**.
4. Não crie nem inclua um client secret em um aplicativo desktop.
5. O acesso ao Minecraft Services pode exigir revisão/autorização adicional do Client ID. Consulte o [processo oficial de revisão de App ID](https://aka.ms/mce-reviewappid).

Cada usuário final não deve criar um registro próprio: o publicador do launcher configura e distribui seu próprio Client ID público. Não existe um Client ID público universal que possa ser reutilizado com segurança.

O aplicativo solicita os escopos `XboxLive.signin` e `offline_access`, sem permissões do Microsoft Graph. A documentação da Microsoft descreve o MSAL Node como versão prévia pública para este cenário; avalie o estado e os termos atuais antes de distribuir.

## Fluxo de autenticação implementado

1. Microsoft OAuth com Device Code Flow; o código é digitado no navegador oficial.
2. Autenticação Xbox Live e autorização XSTS.
3. Login nos Minecraft Services.
4. Verificação de entitlement Java.
5. Consulta do perfil Minecraft, incluindo UUID, nome e skin.

Esse fluxo depende de autorização do Client ID e ainda não foi validado ao vivo. Um HTTP 403 dos Minecraft Services indica que o aplicativo foi recusado; isso **não** determina se a conta tem ou não licença Java.

O login por código de dispositivo não oferece seletor de conta próprio. Para autenticar outra conta, pode ser necessário usar uma janela privada do navegador. O logout do launcher remove a sessão local, mas não encerra a sessão Microsoft do navegador nem revoga tokens na Microsoft.

## Proteção de dados e limitações

- A autenticação ocorre no processo principal; a interface recebe apenas informações sanitizadas do perfil.
- O cache MSAL é cifrado com a API assíncrona `safeStorage` do Electron antes de ser salvo na pasta de dados do aplicativo.
- `accounts.json` guarda metadados de conta e seleção, não tokens.
- URLs de verificação e de textura são validadas; logs e mensagens não devem expor tokens.
- No Linux, o Electron precisa de um provedor seguro do sistema disponível. Se o armazenamento seguro não puder ser usado, o login é bloqueado sem fallback em texto simples.
- O fluxo de Xbox/Minecraft depende de endpoints que não são cobertos por um SDK público estável de Minecraft. O comportamento e os requisitos do serviço podem mudar.
- O Bedrock depende de uma instalação oficial suportada pelo sistema operacional; login e execução Bedrock ainda não estão implementados.

## Testes e o que falta

Os testes automatizados usam respostas simuladas para verificar regras internas, como gerenciamento de contas, cancelamento e expiração, armazenamento, IPC, parsing de perfil e tratamento de erros. **Testes simulados não comprovam que o login Microsoft ou o acesso ao Minecraft funcionam em produção.**

Ainda faltam:

- Aprovação do Client ID e teste real com uma conta Microsoft que possua Minecraft Java.
- Download, instalação e inicialização do jogo.
- Gerenciamento funcional de mods e modpacks.
- Login e integração de Minecraft Bedrock.
- Validação efetiva do aplicativo nas plataformas de distribuição.

Os manifestos de versão Java usam fontes oficiais. Não redistribua arquivos do jogo por fontes não oficiais e respeite os termos, licenças e restrições das plataformas de mods.

## Distribuição

Os scripts de empacotamento estão configurados para Windows (NSIS e portable), macOS (DMG e ZIP) e Linux (AppImage e DEB):

```sh
npm run dist:win
npm run dist:mac
npm run dist:linux
```

Ter um alvo de build não significa que a plataforma foi testada. A distribuição macOS exige assinatura Developer ID e notarização Apple, configuradas fora do repositório. Nunca envie certificados ou credenciais de assinatura ao GitHub.

## Estrutura principal

- `electron/main/services/auth/`: autenticação Microsoft, Xbox/XSTS, perfil e entitlement Minecraft, gerenciamento de contas e cache cifrado.
- `electron/main/ipc/` e `electron/preload/`: IPC validado e APIs restritas para a interface.
- `src/`: interface React e estado sanitizado das contas.
- `tests/`: testes automatizados com serviços simulados.

## Aviso legal

ArkanLauncher é um projeto independente e não oficial. Não é afiliado, endossado ou mantido pela Microsoft ou pela Mojang Studios. Minecraft é uma marca da Mojang Studios. A disponibilidade de recursos pode depender dos serviços, políticas e aprovações de terceiros.
