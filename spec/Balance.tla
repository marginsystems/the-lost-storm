---- MODULE Balance ----
EXTENDS Naturals
CONSTANTS Pool, Cost, Contact, Kill, Regen, Cap, Refill
VARIABLES mana, credit, excess, loops
vars == <<mana, credit, excess, loops>>
Min(a,b) == IF a < b THEN a ELSE b
Init == /\ mana = Pool /\ credit = Cap /\ excess = 0 /\ loops = FALSE
Pulse ==
  /\ mana >= Cost
  /\ \E refund \in {0, Contact, Contact + Kill}, request \in {0, Cap, 12 * Cap} :
       LET room == Min(Cap, credit + Refill)
           paid == Min(request, room)
           next == mana - Cost + refund + Regen
       IN /\ mana' = next
          /\ loops' = (next >= mana)
          /\ credit' = room - paid
          /\ excess' = IF paid > room THEN paid - room ELSE 0
Next == Pulse \/ (mana < Cost /\ UNCHANGED vars)
Safe == /\ mana \in 0..Pool /\ credit \in 0..Cap /\ excess = 0 /\ ~loops
Spec == Init /\ [][Next]_vars /\ WF_vars(Pulse)
Stops == <>(mana < Cost)
====
