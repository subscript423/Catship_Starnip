'use strict';
/*
 * WHAT OUR OWN CREW SAYS when a cat is running a station by itself (see crew-bots.js). Data only: change anything you like.
 *
 * JOB  is what anybody at that station would say. {sys} is a system, {place} somewhere on the chart, {foe} a Pack ship, {way} left or right.
 * SELF is how one particular cat says it, used about half the time instead. The key is the cat, then the same line names, or
 *      'idle', which is said by that cat at any station when nothing is going on.
 */
const JOB = {
  bridge: {
    mine:    ['I have the helm.', 'My chair. Thank you.'],
    yours:   ['You have the helm.', 'All yours. It pulls slightly to the left.'],
    course:  ['Setting course for {place}.', '{place}. I know a way.', 'Next stop, {place}.'],
    around:  ['Going round the Kibble Belt. I just cleaned this ship.', 'Taking the long way round the rocks.'],
    slow:    ['Slowing down. Nobody touch anything.', 'This is close enough. Coming to a stop.'],
    dock:    ['Bringing her in. Gently. Gently.'],
    hunt:    ['It is out here somewhere. Everybody watch the needle.', 'It moved. It always moves. Everybody watch the needle.'],
    warmer:  ['Warmer.', 'Getting warmer. Nobody blink.', 'Yes. Yes. This way.'],
    colder:  ['Colder. Turning round.', 'No. It was the other way.', 'It was right here. It was RIGHT here.'],
    close:   ['It is close. I can feel it in my whiskers.'],
    found:   ['There. THERE. Nobody chase it. I am going to chase it.'],
    fight:   ['Taking us in. Claws, tell me what you need.', 'Here we go. Hold on to something.'],
    dodge:   ['Hard over!', 'Not today.', 'Lean!', 'Running! This is me running!'],
    gun:     ['That gun is looking at us. We are leaving.', 'Moving! Moving!'],
    line:    ['Lining up the tubes. Now would be good.', 'Nose on it. Whenever you like.'],
    order:   ['Orders from the flag. On our way.', 'Heard. Turning.'],
    pod:     ['There is a pod. Slowing down for it.'],
    limp:    ['We are going to go and sit over there for a minute.'],
    roam:    ['Let us go and look at {place}.', 'I have always wanted to see {place}.'],
  },
  engineering: {
    mine:    ['I have engineering. Oh, you left it warm.', 'I will take it from here.'],
    yours:   ['All yours. Do not lick anything.', 'You have engineering. I was nearly finished.'],
    hit:     ['{sys}. On my way.', 'That was the {sys}. I heard it.', 'The {sys} again. Of course it is.', 'I was just sitting down. {sys}. Fine.', 'Something fell off the {sys}. I am going to go and look at it.'],
    align:     ['There is a red dot in here. I am handling it like a professional.', 'It is only a dot. It is only a dot. It is only a dot.'],
    sequence:  ['Press this one, then this one, then... I was watching. I was.', 'It wants me to press its toes. I do not like having MY toes pressed.'],
    freq:      ['It is upset. I am going to sit with it a while.', 'You have to listen to it. That is all any of us want.'],
    wires:     ['Who left yarn in the {sys}? Never mind. I know who.', 'I am untangling it. I am NOT playing with it.'],
    purge:     ['It has a hairball. Everybody stand back.', 'Better out than in. Actually, no. In. Keep it in.'],
    fixed:   ['{sys} back. You are welcome.', '{sys} fixed. Nobody saw how.', 'The {sys} are purring again.', 'There. {sys}. Stop hitting things.', 'Good as new. I am going to lie on it for a while.'],
    late:    ['The {sys} are down. I am working on it. Do not look at me.'],
    scan:    ['Everything to the whiskers.', 'Giving you all the whiskers I have.'],
    travel:  ['Zoomies to full. Off you go.'],
    fight:   ['Claws and hackles, coming up.', 'Moving power to the claws. The heating will have to wait.'],
    crip:    ['We are mostly holes. Give me a minute.'],
  },
  tactical: {
    mine:    ['I have the claws.', 'Let me. I have been wanting to.'],
    yours:   ['The claws are yours. Be nice to them.', 'Your turn. The red one is the good one.'],
    contact: ['I see a {foe}. It has not seen me being this calm.', '{foe}. Claws are out.', 'There is a {foe}. I want it.'],
    more:    ['There is another one. {foe}.', 'A {foe}, as well. Good.'],
    kill:    ['Got it.', 'Down. Next.', 'I was gentle.', 'It started it.'],
    torp:    ['Pounce away.', 'Torpedo out. Do not wait up.'],
    swat:    ['Swatted.', 'Got that one out of the air.', 'No, thank you.'],
    blind:   ['It is behind us. Turn {way}.', 'I cannot reach it. Bring us {way}.', 'Wrong side. {way}, please.'],
    far:     ['Too far. Get me closer.', 'I cannot reach it from here.'],
    dry:     ['We are out of torpedoes. I may have been enjoying myself.'],
    clear:   ['That is all of them. Claws away.', 'Nobody left. Pity.'],
  },
};

const SELF = {
  biscuit: {
    idle: ['Is this chair adjustable?', 'I am flying a spaceship. I am FLYING a SPACESHIP.', 'Nobody told me not to press this one. I am not going to press it.', 'I made a checklist. Step nine is to check the checklist.', 'Does anybody else hear humming? Is it meant to hum?'],
    mine: ['I have it! I have it. Do I have it?'], yours: ['You have it. Thank goodness.'], fight: ['Oh no. All right. Oh no.'], dodge: ['Left! No! Yes! LEFT!', 'That was on purpose!'],
    fixed: ['{sys} fixed! I followed the instructions!'], hit: ['The {sys}! It was not me!'], kill: ['I did that? I DID THAT.'], contact: ['There is a {foe}. An actual {foe}.'],
    dock: ['Do not scratch the paint. Do not scratch the paint.'], slow: ['Slowing down. This is the part I practiced.'],
  },
  button: {
    idle: ['I have rewired the kettle. You will thank me.', 'This ship is held together by yarn and my personal reputation.', 'I would like it noted that nothing is broken. Yet.', 'I run a very tidy engine room. Ignore the sock.', 'Everything is under control. I have a chart. It goes up.'],
    mine: ['Leave it to me. Everybody does.'], yours: ['You have engineering. I have left notes.'], hit: ['{sys}. I shall see to it personally.'], fixed: ['{sys} restored. Do write that down.', 'The {sys} are better than new. They were not very good new.'],
    late: ['The {sys} are down. It was like that when I got here.'], kill: ['Note the time, please.'], dodge: ['Textbook.'], scan: ['Whiskers at full. Carry on.'],
  },
  sock: {
    idle: ['It is warm in here. Do not wake me unless it explodes.', 'I miss my box.', 'Which one of these is the heater?', 'Quiet, is it not? I like it quiet.', 'I am awake. I was resting the front half.'],
    mine: ['Fine. I am up.'], yours: ['Good. Goodnight.'], contact: ['Oh. A {foe}. All right, I am up.'], kill: ['Huh. That worked.', 'Can I sit down now?'], swat: ['It was in my way.'], clear: ['Is that all of them? Good. Lights off.'],
    fixed: ['{sys} work now. I kicked it.'], blind: ['It is behind us. I am not getting up. Turn {way}.'], torp: ['There it goes.'],
  },
  mew:     { idle: ['I am an admiral. I have staff for this.', 'You may tell people I was here.'], kill: ['Impertinent.'], fixed: ['The {sys} have been spoken to.'], dodge: ['I moved because I wanted to.'] },
  koloth:  { idle: ['You are all doing fine.', 'No hurry. We get there when we get there.'], kill: ['Got him. Sorry about that.'], fixed: ['The {sys} just needed a little company.'], hit: ['It is all right. It is only the {sys}.'] },
  zoey:    { idle: ['Has everybody been to the box? We are not stopping.', 'Sit up straight. We are in space.'], kill: ['And stay down.'], fixed: ['{sys} done. Who made this mess?'] },
  pippin:  { idle: ['It is rather pretty out there.', 'I would like this room to myself, thank you.'], kill: ['Mine, I think.'], fixed: ['The {sys} are fine now. Please do not touch them.'], dodge: ['How rude.'] },
  moonpie: { idle: ['You fly. I will worry.', 'Nobody is getting on this ship.'], kill: ['He looked at you wrong. Handled.', 'Dead. Next one.'], contact: ['A {foe}. It is looking at us. I do not like that.'], hit: ['They hit our {sys}. OUR {sys}.'] },
  jade:    { idle: ['Can we go faster? Can we go faster now?', 'I love this ship! I love this button!'], kill: ['Too much! You were too much! I had to bite you!', 'Boop. Dead.'], contact: ['A {foe}! Can I have it? Can I have it?'], fixed: ['{sys} fixed! I hugged it!'], dodge: ['AGAIN! AGAIN!'] },
  jude:    { idle: ['Does anyone else have a button that says EJECT?', 'I am helping!'], kill: ['Did I do that? Which button was it?'], fixed: ['{sys} fixed! I have two pieces left over!'], hit: ['The {sys} fell off. Part of it. A small part.'], slow: ['How do you stop this thing? Oh. Like that.'] },
  toast:   { idle: ['...nobody knows we are here. Good.', 'I found a good spot behind the reactor.'], contact: ['...there is a {foe}. I am under the desk.'], kill: ['...is it gone?'], fixed: ['...{sys} fixed. I am going back behind them now.'] },
  z:       { idle: ['My hackles itch.', 'I would like to file a complaint.', 'Who has been in my SPACE?'], kill: ['GOOD.'], hit: ['The {sys}! AGAIN! Nobody LISTENS to me!'], fixed: ['{sys} FIXED. You are WELCOME.'] },
  lulu:    { idle: ['Has everyone eaten? I have eaten. I could eat again.', 'There were snacks in this drawer. There were.'], fixed: ['{sys} fixed. That is hungry work.'], kill: ['Somebody get that one a plate. Oh. Never mind.'] },
  olof:    { idle: ['Fine night. Bit loud.', 'I will be right here. I am always right here.'], fixed: ['There now. The {sys} will be all right.'], hit: ['Easy. Let me look at those {sys}.'], kill: ['I will send a pod for them.'] },
};

module.exports = { JOB, SELF };
