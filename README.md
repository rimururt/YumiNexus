
# Yumi Nexus

Plataforma digital de bots, automações e organização de projetos do Yumi Studio.

## Serviços

- Yumi Bot — bots e integrações para Discord.
- Yumi Automations — criação e gerenciamento de automações.
- Yumi Projects — organização e acompanhamento de projetos.
- Yumi Dashboard — painel de controle da plataforma.

## Tecnologias

- Cloudflare Workers
- Cloudflare D1
- JavaScript
- Python (bot)

## Configurações do Cloudflare

Worker: `yumi-nexus`

### Secrets planejados

| Nome | Finalidade |
|---|---|
| `DISCORD_TOKEN` | Autenticação do bot Discord |
| `BOT_API_SECRET` | Comunicação segura entre bot e servidor |

Esses secrets só devem ser cadastrados quando a integração correspondente for implementada.

### Regras de segurança

1. Nunca colocar valores secretos no GitHub.
2. Cadastrar segredos pelo painel do Cloudflare.
3. Nunca declarar um secret dentro de `vars` no Wrangler.
4. Não compartilhar chaves em conversas ou capturas de tela.
5. Conferir o ambiente de produção após cada implantação.
6. Manter este inventário atualizado quando novas variáveis forem necessárias.

## Implantação

Comando utilizado:

`npx wrangler deploy`

Após cada implantação, verificar se o Worker correto continua publicado e se os secrets necessários permanecem configurados.

## Desenvolvimento

Projeto mantido pelo Yumi Studio.
