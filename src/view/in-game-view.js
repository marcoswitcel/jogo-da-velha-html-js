import { AppContext } from '../app-context.js';
import { TicTacToe } from '../tic-tac-toe.js';
import { getTemplateById } from '../utils.js';
import { MenuView } from './menu-view.js';
import { View } from './view.js';

export class InGameView extends View {
  /**
   * @type {1|2}
   */
  playerMode;

  /**
   * @type {TicTacToe}
   */
  ticTacToe;

  acceptingClicks = true;

  /**
   * @type {HTMLElement}
   */
  playerDisplay;

  /**
   * @type {HTMLElement[]}
   */
  gridCellElements;

  /**
   * @type {boolean}
   * @private
   */
  displayingPausedModal = false;

  /**
   * @type {{ runAfterTimestamp: number, awaitPause: boolean, callback: () => void }[]}
   */
  queuedToRun = [];

  /**
   * @param {AppContext} ctx 
   * @param {1|2} playerMode
   */
  constructor(ctx, playerMode) {
    super('app-view-in-game', getTemplateById('app-view-in-game'), ctx, ctx.i18n.getTextLocale('page.in_game.page_title'));
    this.playerMode = playerMode;
    this.ticTacToe = new TicTacToe();
    // elementos
    this.playerDisplay = this.query('.player-display')[0];
    this.gridCellElements = this.query('.grid__cell');
  }

  setup() {
    this.updatePlayerDisplay();

    this.ctx.resetPlayState();
    
    document.addEventListener('keyup', this.handleKeyUp);

    this.gridCellElements.forEach(entry => {
      entry.addEventListener('click', _ => {

        if (!this.acceptingClicks) return;

        const index = parseInt(entry.dataset.index);
        const row = Math.floor(index / 3);
        const col = index % 3;

        console.assert(row >= 0 && row < 3);
        console.assert(col >= 0 && col < 3);

        if (this.ticTacToe.grid[row][col] != '-') return;

        this.ticTacToe.grid[row][col] = this.ctx.player;
        
        entry.innerText = this.ctx.player;

        this.processChoice();
      });
    })
  }

  cleanup() {
    document.removeEventListener('keyup', this.handleKeyUp);
  }

  /**
   * 
   * @param {number} timestamp 
   */
  update(timestamp) {
    if (this.queuedToRun.length === 0) return;

    /**
     * @type {typeof this.queuedToRun}
     */
    const stillQueuedToRun = [];

    for (const entry of this.queuedToRun) {
      if (entry.runAfterTimestamp > timestamp || (this.displayingPausedModal && entry.awaitPause)) {
        stillQueuedToRun.push(entry);
      } else {
        try {
          entry.callback();
        } catch (ex) {
          console.error(ex);
        }
      }
    }

    this.queuedToRun = stillQueuedToRun;
  }

  /**
   * 
   * @param {KeyboardEvent} e 
   */
  handleKeyUp = (e) => {
    if (e.code === 'Escape') {
      if (this.displayingPausedModal) {
        this.closePausedModal();
      } else if (!this.ctx.isModalOpen()) {
        this.openPausedModal();
      }
    }
  }

  /**
   * @private
   */
  lockGridInput() {
    this.acceptingClicks = false;
  }

  /**
   * @private
   */
  unlockGridInput() {
    this.acceptingClicks = true;
  }
  /**
   * @private
   */
  updatePlayerDisplay(message = '') {
    this.playerDisplay.innerHTML = `${this.ctx.i18n.getTextLocale('page.in_game.player')}: ${this.ctx.player}` + ((message) ? `<br> ${message}` : '');
    this.playerDisplay.dataset.turn = this.ctx.player;
  }

  clearPlayerDisplay() {
    this.playerDisplay.innerHTML = '';
  }

  makePlayer2Choice() {
    this.lockGridInput();

    // feito assim pro texto não aparecer emediatamente...
    this.setTimeout(200, true, () => {
      this.updatePlayerDisplay(this.ctx.i18n.getTextLocale('page.in_game.deciding'));
    });

    const minDelayForChoice = 500;
    const additionalVariance = 1000;
    this.setTimeout(minDelayForChoice + Math.random() * additionalVariance, true, () => {
      let found = false;
      let i = 0, j = 0;
      let filledSpots = this.ticTacToe.countFilledSpots();

      // primeiro movimento
      if (filledSpots === 0) {
        found = true;
        // @note João, por hora fixo, mas seria legal pegar alguma das quatro arestas de forma aleatória
        [i, j] = [2, 0];
      }  else if (filledSpots === 1) {
        found = true;
        if (this.ticTacToe.grid[1][1] === '-') {
          [i, j] = [1, 1];
        } else {
          const coords = this.ticTacToe.findEmptyBorder();
          if (coords) {
            [i, j] = coords;
          } else {
            console.assert(false, "Não deveria acontecer, pois só deveria ter um espaço preenchido");
          }
        }
      } else {
        let finalMove = this.findFinalMoveIfAny(this.ctx.player);
  
        // se não achou um movimento vitorioso para o jogador atual, busca de o oponente
        // terá uma jogada vitoriosa disponível e tenta impedir
        if (!finalMove) {
          finalMove = this.findFinalMoveIfAny(this.ctx.getOtherPlayer());
        }
  
        if (finalMove) {
          [ i, j ] = finalMove;
          found = true;
        } else {
          // encontra primeira célula vazia
          outer:
          for (i = 0; i < 3; i++) {
            for (j = 0; j < 3; j++) {
              if (this.ticTacToe.grid[i][j] === '-') {
                found = true;
                break outer;
              }
            }
          }
        }
      }

      if (found) {
        this.ticTacToe.grid[i][j] = this.ctx.player;
        const index = i * 3 + j;
        console.assert(index < this.gridCellElements.length);
        this.gridCellElements[index].innerText = this.ctx.player;
        
        // @todo João, refazer isso com uma classe de animação...
        this.gridCellElements[index].classList.add('active');
        setTimeout(() => {
          this.gridCellElements[index].classList.remove('active');
        }, 40);

        this.unlockGridInput();
        this.processChoice();

        return;
      }

      console.assert(false, "Não deveria ter passado por aqui sem nenhum espaço em branco na Grid. Avaliar");
      console.table(this.ticTacToe.grid);
      
    });
  }

  /**
   * @param {'X'|'O'} player
   * 
   * @returns {false|number[]}
   */
  findFinalMoveIfAny(player) {
    const grid = this.ticTacToe.grid;

    for (let i = 0; i < 3; i++) {
      let empty = 0;
      let fromPlayer = 0;
      for (let j = 0; j < 3; j++) {
        empty += Number(grid[i][j] === '-');
        fromPlayer += Number(grid[i][j] === player);
      }

      if (empty === 1 && fromPlayer === 2) {
        for (let j = 0; j < 3; j++) {
          if (grid[i][j] === '-') return [i, j];
        }
      }
    }

    for (let i = 0; i < 3; i++) {
      let empty = 0;
      let fromPlayer = 0;
      for (let j = 0; j < 3; j++) {
        empty += Number(grid[j][i] === '-');
        fromPlayer += Number(grid[j][i] === player);
      }

      if (empty === 1 && fromPlayer === 2) {
        for (let j = 0; j < 3; j++) {
          if (grid[j][i] === '-') return [j, i];
        }
      }
    }

    // @todo joão, terminar de testar diagonais
    {
      let empty = 0;
      let fromPlayer = 0;
      for (let i = 0; i < 3; i++) {
        empty += Number(grid[i][i] === '-');
        fromPlayer += Number(grid[i][i] === player);
      }

      if (empty === 1 && fromPlayer === 2) {
        for (let i = 0; i < 3; i++) {
          if (grid[i][i] === '-') return [i, i];
        }
      }
    }

    {
      let empty = 0;
      let fromPlayer = 0;
      for (let i = 0; i < 3; i++) {
        empty += Number(grid[i][2 - i] === '-');
        fromPlayer += Number(grid[i][2 - i] === player);
      }

      if (empty === 1 && fromPlayer === 2) {
        for (let i = 0; i < 3; i++) {
          if (grid[i][2 - i] === '-') return [i, 2 - i];
        }
      }
    }

    return false;
  }

  /**
   * @private
   */
  processChoice() {
    this.clearPlayerDisplay();

    if (this.ticTacToe.checkForWin()) {
      this.ctx.confirm(
        // @note João, talvez ajustar essa frase para incluir o nome do jogador no meio ao invés de no final, como por exemplo: "O jogador 'x' ganhou"
        this.ctx.i18n.getTextLocale('page.in_game.victory_of_player') + this.ctx.player,
        this.ctx.i18n.getTextLocale('page.in_game.do_you_want_to_play_again'), {
        confirm: () => {
          this.ctx.queueToChange(new InGameView(this.ctx, this.playerMode));
        },
        decline: () => {
          this.ctx.queueToChange(new MenuView(this.ctx));
        },
      });
    } else if (this.ticTacToe.checkForATie()) {
      this.ctx.confirm(
        this.ctx.i18n.getTextLocale('page.in_game.the_game_ended_in_a_draw'),
        this.ctx.i18n.getTextLocale('page.in_game.do_you_want_to_play_again'), {
        confirm: () => {
          this.ctx.queueToChange(new InGameView(this.ctx, this.playerMode));
        },
        decline: () => {
          this.ctx.queueToChange(new MenuView(this.ctx));
        },
      });
    } else {
      this.ctx.changePlayer();
      this.updatePlayerDisplay();

      if (this.playerMode == 2 && this.ctx.player === 'X') {
        this.makePlayer2Choice();
      }
    }
  }

  onBackPressed() {
    if (!this.ctx.isModalOpen()) {
     this.openPausedModal();
    }
    
    return true;
  }

  /**
   * @private
   */
  openPausedModal() {
    this.displayingPausedModal = true;

    this.ctx.confirm(this.ctx.i18n.getTextLocale('page.in_game.paused'), this.ctx.i18n.getTextLocale('page.in_game.what_do_you_want_to_do'), {
      confirmDescription: this.ctx.i18n.getTextLocale('page.in_game.resume_play'),
      declineDescription: this.ctx.i18n.getTextLocale('global.back_to_menu'),
      confirm: () => {
        this.closePausedModal();
      },
      decline: () => {
        this.ctx.queueToChange(new MenuView(this.ctx));
      },
    });
  }

  /**
   * @private
   */
  closePausedModal() {
    this.displayingPausedModal = false;

    this.ctx.hiddeModal();
  }

  /**
   * 
   * @param {number} timeout 
   * @param {boolean} awaitPause 
   * @param {() => void} callback 
   */
  setTimeout(timeout, awaitPause, callback) {
    this.queuedToRun.push({ 
      runAfterTimestamp: performance.now() + timeout,
      awaitPause: awaitPause,
      callback: callback,
    });
  }
}
