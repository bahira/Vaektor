'use strict';
Arcade.words={};
for(const row of `nudge|Nudge a reel|Décaler un rouleau|リールをずらす|微调转轴
nudgeD|Rotate reel|Décaler le rouleau|リール移動|移动转轴
merge|Merge duplicates|Fusionner les doubles|重複を合成|合并重复队员
danger|Boss encounter|Combat de boss|ボス戦|首领战
shield|Shield|Protection|シールド|护盾
summary|Run summary|Bilan de partie|戦績|战绩
draws|Spins|Tirages|スピン|转动
hold|Checkpoint restored|Partie reprise|再開しました|进度已恢复
saved|Progress saved|Progression sauvegardée|保存済み|进度已保存
countdown|Next encounter in|Prochaine rencontre dans|次の戦闘まで|距下场战斗
bossHP|Boss health|Vie du boss|ボスの体力|首领生命
launch|Start battle|Lancer le combat|戦闘開始|开始战斗
cancel|Stop auto chain|Arrêter l’enchaînement|自動進行停止|停止自动连战
special|Cast team strike|Frappe d’équipe|連携攻撃|合击
spin|Spin & fight|Tirer et combattre|回して出撃|转动并迎战
again|Next encounter|Rencontre suivante|次の戦闘|下一场
burst|Unleash|Déchaîner|解放|释放
auto|Auto chain|Enchaîner|自動進行|自动连战
speed|Speed|Vitesse|速度|速度
sound|Sound|Son|音声|声音
prefs|Settings|Réglages|設定|设置
close|Close|Fermer|閉じる|关闭
voice|Voice|Voix|ボイス|配音
crew|Company|Compagnie|仲間|队伍
players|Performers|Artistes|出演者|演员
reels|The oracle|L’oracle|神託|神谕
room|Encounter|Rencontre|戦闘|遭遇
ready|Ready|Prêt|準備完了|就绪
live|Live|En scène|開演|演出中
prep|Choose a lead to favor their seal. One spin summons allies and starts combat.|Choisis la vedette pour favoriser son sceau. Un tirage invoque les alliées et lance le combat.|主役を選んで印の確率を上げよう。回すと召喚と戦闘が始まる。|选择领衔者提高其印记权重。转动后召唤并自动开战。
free|Free spin|Tirage gratuit|無料スピン|免费转动
focus|Favored seal|Sceau favorisé|優先の印|偏好印记
combat|Auto battle|Combat auto|自動戦闘|自动战斗
roll|Reels spinning|Tirage en cours|抽選中|转动中
gift|Choose your spoils|Choisis ton butin|戦利品を選択|选择战利品
heal|Rose tonic|Tonique de rose|薔薇の霊薬|玫瑰药水
healD|Restore 3 seals and block the next breach.|Restaure 3 sceaux et bloque la prochaine percée.|封印を3回復し、次の突破を防ぐ。|恢复3层封印并抵挡下次突破。
coin|Gilded tip|Pourboire doré|金の報酬|金币打赏
coinD|Gain 3 coins and 8% strike damage.|Gagne 3 pièces et 8 % de dégâts.|金貨3枚と攻撃力8%を獲得。|获得3枚金币，攻击提高8%。
gem|Prism case|Écrin prismatique|虹の宝箱|棱彩宝匣
gemD|Promote a low-rank ally and gain 4% damage.|Promeut une alliée de bas rang et ajoute 4 % de dégâts.|低ランクの仲間を強化し、攻撃力4%上昇。|提升低阶队员并提高4%攻击。
bonus|Extra spin · 3 coins|Tirage bonus · 3 pièces|追加スピン · 金貨3|额外转动 · 3金币
bonusD|Recruit before the next fight|Recrute avant le prochain combat|次の戦闘前に召喚|战前招募
nomatch|No line · +2 coins. Next draw guarantees a line.|Aucune ligne · +2 pièces. Prochaine ligne garantie.|ラインなし · 金貨+2。次回は確定。|未连线 · +2金币。下次保底连线。
common|Common|Ordinaire|コモン|普通
rare|Rare|Rare|レア|稀有
epic|Epic|Épique|エピック|史诗
legend|Legendary|Légendaire|伝説|传说
jackpot|Jackpot|Jackpot|大当たり|头奖
rank|Rank|Rang|ランク|阶级
life|Seals|Sceaux|封印|封印
cash|Coins|Pièces|金貨|金币
kills|Defeated|Vaincus|撃破|击败
prize|Spoils claimed|Butin obtenu|戦利品獲得|已获战利品
road|Ashwood Road|Le chemin des frênes|トネリコの道|白蜡林道
ford|The Flooded Ford|Le gué noyé|水没した浅瀬|淹水渡口
pass|The Masked Pass|La passe des Masques|仮面の峠|假面山口
gate|Bellkeeper’s Gate|La porte de la sonneuse|鐘守の門|守钟人之门
stair|Seventy Steps|Les soixante-dix marches|七十段の階段|七十级台阶
bell|The Cracked Bell|La cloche fendue|割れた鐘|裂钟
victory|Curtain call|Rappel|終幕|谢幕
lost|The line broke|La ligne a cédé|防衛失敗|防线失守
retry|Retry encounter|Reprendre la rencontre|戦闘を再試行|重试战斗
new|New run|Nouvelle partie|新しい旅|重新开始
mix|Audio & language|Son et langues|音声と言語|音频与语言
lang|Interface|Interface|表示言語|界面
match|Match interface|Suivre l’interface|表示言語と同じ|跟随界面
off|Off|Non|オフ|关闭
on|On|Oui|オン|开启
help|Three equal seals on a row, column or diagonal recruit a fighter. At six units, matches promote allies. Overdrive fires automatically at full charge.|Trois sceaux identiques en ligne, colonne ou diagonale recrutent une alliée. À six unités, les lignes renforcent la troupe. La jauge pleine déclenche la furie automatiquement.|縦・横・斜めに同じ印が3つで召喚。6人揃うと仲間を強化。ゲージ満タンで奥義が自動発動。|同印横竖斜三连即可招募。满六人后强化队员。能量满时自动释放绝技。
ab|Ione hears her sister’s bell. The last stroke always comes early.|Ione reconnaît sa sœur au dernier coup de cloche, toujours en avance.|最後の一打が早い。イオネは妹の鐘に気づいた。|最后一声总会早半拍。伊欧涅认出了妹妹的钟声。
ab2|A ribbon on the bridge. Her sister made it this far.|Un ruban sur le pont. Sa sœur est passée par ici.|橋に妹のリボン。ここまでは来たようだ。|桥上留着丝带。妹妹来过这里。
ab3|The cracked bell rings from inside. Ione reaches for the rope.|La cloche fendue sonne de l’intérieur. Ione tend la main vers la corde.|割れた鐘が内側から鳴る。イオネが綱に手を伸ばす。|裂钟从内部响起。伊欧涅伸手去握钟绳。
ring|Ring the bell|Sonner la cloche|鐘を鳴らす|敲响钟声
cut|Cut the rope|Couper la corde|綱を切る|割断钟绳
ringEnd|Every rooftop answers three times. The sisters laugh at the early third stroke.|Sur chaque toit, trois coups répondent. Au troisième, trop tôt, les sœurs éclatent de rire.|屋根という屋根から三打。早すぎる三打目に姉妹は笑った。|每座屋顶都响了三声。第三声早了，姐妹俩笑了。
cutEnd|The bell falls into the mist. Two sisters walk home together.|La cloche tombe dans la brume. Les deux sœurs rentrent ensemble.|鐘は霧に落ち、姉妹は共に帰る。|钟坠入雾中，姐妹俩并肩回家。
tipsEnd|Three purses clink. Kit bills the defeated House for the drinks.|Trois bourses tintent. Kit facture les consommations à la Banque vaincue.|三つの財布が鳴る。飲み代は胴元につけた。|三只钱袋叮当作响，酒钱记在了庄家账上。
showEnd|They nail the brass lion above the door. Tonight the stage belongs to them.|Elles fixent le lion de laiton au-dessus de la porte. Ce soir, la scène est à elles.|真鍮の獅子を入口に掲げた。今夜からここは三人の舞台だ。|她们把黄铜狮挂在门头，从今晚起，舞台属于她们。
endChoice|Choose your ending|Choisis ta fin|結末を選ぶ|选择结局
paused|Paused|En pause|一時停止|已暂停
resume|Resume|Reprendre|再開|继续
hint|Space / Enter|Espace / Entrée|スペース / Enter|空格 / 回车
armed|Auto at full charge|Auto à pleine charge|満タンで自動|蓄满自动释放
finished|Run complete|Parcours terminé|クリア|远征完成
other|Switch game|Changer de jeu|ゲーム切替|切换游戏`.split('\n')){const [k,...v]=row.split('|');Arcade.words[k]=v}
Arcade.text=(k,lang)=>Arcade.words[k]?.[({en:0,fr:1,ja:2,zh:3})[lang]??0]??k;
